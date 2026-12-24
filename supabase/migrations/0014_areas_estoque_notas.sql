-- Queiroz Gestão · melhorias que vieram do Sabor do Espeto (sem autoatendimento: o pedido continua passando pela mesa)
--  1) Cozinha por áreas: cada categoria diz de qual área é (ex.: Espetos, Porções, Bebidas) e cada
--     computador/tela da cozinha imprime só a sua área. O banco entrega cada área de um pedido a um
--     aparelho só (nunca sai em dobro) e as outras áreas do mesmo pedido continuam na fila.
--  2) Estoque: itens com saldo, mínimo para avisar, quais pratos gastam cada item, baixa sozinha
--     quando o pedido é lançado (e volta quando o item é tirado ou o pedido cancelado), entrada de
--     mercadoria e contagem com diferença.
--  3) Nota fiscal: configuração guardada só para o dono. A emissão fica desligada até o contador passar os dados.
-- Tudo aqui só ACRESCENTA (colunas novas com padrão, tabelas novas). O que já existe continua igual.
-- Roda tudo junto: se der erro em qualquer parte, nada fica pela metade.
begin;

-- ---------------------------------------------------------------------------
-- 1) Cozinha por áreas
-- ---------------------------------------------------------------------------
alter table public.categories add column if not exists area_cozinha text
  check (area_cozinha is null or char_length(btrim(area_cozinha)) between 1 and 20);
alter table public.orders add column if not exists areas_impressas text[] not null default '{}';

-- Área de um produto: a da categoria, ou "Cozinha" quando não tem.
create or replace function app.area_do_produto(p_product uuid)
returns text language sql stable security definer set search_path = public as $$
  select coalesce(nullif(btrim(c.area_cozinha), ''), 'Cozinha')
  from public.products p left join public.categories c on c.id = p.categoria_id
  where p.id = p_product
$$;

-- Áreas da casa (para a cozinha escolher a sua).
create or replace function public.areas_cozinha(p_tenant uuid)
returns text[] language plpgsql stable security definer set search_path = public as $$
begin
  if not app.has_role(p_tenant, '{dono,gerente,garcom,cozinha}') then raise exception 'sem permissão' using errcode = '42501'; end if;
  return coalesce((
    select array_agg(a order by a) from (
      select distinct coalesce(nullif(btrim(area_cozinha), ''), 'Cozinha') a
      from public.categories where tenant_id = p_tenant and ativa
    ) x
  ), array['Cozinha']);
end $$;
revoke all on function public.areas_cozinha(uuid) from public, anon;
grant execute on function public.areas_cozinha(uuid) to authenticated, service_role;

-- A tela de uma área pega os pedidos que têm itens dela e ainda não saíram nessa área.
-- p_extras: esta tela também imprime as fichas do caixa e as notinhas de conta (marque em uma só).
create or replace function public.pegar_area_para_imprimir(p_tenant uuid, p_area text, p_atraso int default 0, p_extras boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_limite timestamptz := now() - make_interval(secs => greatest(0, least(coalesce(p_atraso, 0), 120)));
  v_area text := left(btrim(coalesce(p_area, '')), 20);
  v_pedidos jsonb := '[]'; v_fichas jsonb := '[]'; v_notas jsonb := '[]';
begin
  if not app.has_role(p_tenant, '{dono,gerente,garcom,cozinha}') then raise exception 'sem permissão' using errcode = '42501'; end if;
  if v_area = '' then raise exception 'area_invalida' using errcode = '22023'; end if;

  with pegos as (
    update public.orders o set areas_impressas = array_append(o.areas_impressas, v_area), impresso_em = coalesce(o.impresso_em, now())
    where o.id in (
      select x.id from public.orders x
      where x.tenant_id = p_tenant and x.status = 'novo' and not (v_area = any (x.areas_impressas))
        and x.criado_em > now() - interval '3 hours' and x.criado_em <= v_limite
        and exists (select 1 from public.order_items i where i.order_id = x.id and app.area_do_produto(i.product_id) = v_area)
      order by x.criado_em limit 20
      for update skip locked
    )
    returning o.id, o.criado_em
  )
  select coalesce(jsonb_agg(id order by criado_em), '[]') into v_pedidos from pegos;

  if p_extras then
    with pegas as (
      update public.vendas v set impressa_em = now()
      where v.id in (
        select x.id from public.vendas x
        where x.tenant_id = p_tenant and x.imprimir_cozinha and x.impressa_em is null and x.cancelada_em is null
          and x.criado_em > now() - interval '3 hours' and x.criado_em <= v_limite
        order by x.criado_em limit 10
        for update skip locked
      )
      returning v.id, v.criado_em, v.criado_por
    )
    select coalesce(jsonb_agg(jsonb_build_object(
      'venda_id', p.id, 'criado_em', p.criado_em, 'criado_por', p.criado_por,
      'fichas', (select coalesce(jsonb_agg(jsonb_build_object('codigo', f.codigo, 'nome', f.nome, 'product_id', f.product_id) order by f.criado_em, f.codigo), '[]')
                 from public.fichas f where f.venda_id = p.id)
    ) order by p.criado_em), '[]') into v_fichas from pegas p;

    with pegas as (
      update public.impressoes i set impressa_em = now()
      where i.id in (
        select x.id from public.impressoes x
        where x.tenant_id = p_tenant and x.impressa_em is null
          and x.criado_em > now() - interval '30 minutes' and x.criado_em <= v_limite
        order by x.criado_em limit 10
        for update skip locked
      )
      returning i.criado_em, i.conteudo
    )
    select coalesce(jsonb_agg(conteudo order by criado_em), '[]') into v_notas from pegas;
  end if;

  return jsonb_build_object('pedidos', v_pedidos, 'vendas', v_fichas, 'notas', v_notas);
end $$;
revoke all on function public.pegar_area_para_imprimir(uuid, text, int, boolean) from public, anon;
grant execute on function public.pegar_area_para_imprimir(uuid, text, int, boolean) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2) Estoque
-- ---------------------------------------------------------------------------
create table if not exists public.estoque_mesas_itens (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  nome text not null check (char_length(btrim(nome)) between 2 and 60),
  unidade text not null default 'un' check (char_length(btrim(unidade)) between 1 and 12),
  saldo numeric(12, 3) not null default 0,
  minimo numeric(12, 3) not null default 0 check (minimo >= 0 and minimo < 1000000),
  contado_em timestamptz,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (id, tenant_id)
);
create index if not exists estoque_mesas_itens_tenant on public.estoque_mesas_itens (tenant_id, nome);

-- Quanto cada prato gasta do item (por unidade vendida). Ex.: "Espetinho de carne" gasta 1 "Espeto de carne".
create table if not exists public.estoque_mesas_receitas (
  tenant_id uuid not null,
  item_id uuid not null,
  product_id uuid not null references public.products (id) on delete cascade,
  quantidade numeric(12, 3) not null check (quantidade > 0 and quantidade <= 1000),
  primary key (item_id, product_id),
  foreign key (item_id, tenant_id) references public.estoque_mesas_itens (id, tenant_id) on delete cascade
);
create index if not exists estoque_mesas_receitas_produto on public.estoque_mesas_receitas (product_id);

create table if not exists public.estoque_mesas_movs (
  id bigint generated always as identity primary key,
  tenant_id uuid not null,
  item_id uuid not null,
  tipo text not null check (tipo in ('inicio', 'entrada', 'venda', 'devolucao', 'contagem', 'perda')),
  qtd numeric(12, 3) not null,   -- quanto mudou (+ entrou, - saiu)
  saldo numeric(12, 3) not null, -- saldo depois
  obs text check (obs is null or char_length(obs) <= 120),
  criado_por uuid references auth.users (id) on delete set null,
  criado_em timestamptz not null default now(),
  foreign key (item_id, tenant_id) references public.estoque_mesas_itens (id, tenant_id) on delete cascade
);
create index if not exists estoque_mesas_movs_item on public.estoque_mesas_movs (tenant_id, item_id, criado_em desc);
create index if not exists estoque_mesas_movs_quando on public.estoque_mesas_movs (tenant_id, criado_em desc);

alter table public.estoque_mesas_itens enable row level security;
alter table public.estoque_mesas_receitas enable row level security;
alter table public.estoque_mesas_movs enable row level security;
revoke all on public.estoque_mesas_itens, public.estoque_mesas_receitas, public.estoque_mesas_movs from anon, authenticated;
-- toda a equipe lê (para ver o aviso de "acabando"); só dono/gerente mexe, e sempre pelas funções abaixo
grant select on public.estoque_mesas_itens, public.estoque_mesas_receitas to authenticated;
grant select on public.estoque_mesas_movs to authenticated;
drop policy if exists estoque_mesas_itens_select on public.estoque_mesas_itens;
create policy estoque_mesas_itens_select on public.estoque_mesas_itens for select to authenticated using (app.is_member(tenant_id));
drop policy if exists estoque_mesas_receitas_select on public.estoque_mesas_receitas;
create policy estoque_mesas_receitas_select on public.estoque_mesas_receitas for select to authenticated using (app.is_member(tenant_id));
drop policy if exists estoque_mesas_movs_select on public.estoque_mesas_movs;
create policy estoque_mesas_movs_select on public.estoque_mesas_movs for select to authenticated using (app.has_role(tenant_id, '{dono,gerente}'));

-- Mexe no saldo de todos os itens que o produto gasta (sinal -1 = saiu, +1 = voltou).
create or replace function app.estoque_mexer(p_tenant uuid, p_product uuid, p_qtd numeric, p_tipo text)
returns void language plpgsql security definer set search_path = public as $$
declare r record; v_saldo numeric;
begin
  if p_product is null or coalesce(p_qtd, 0) = 0 then return; end if;
  for r in
    select e.id, rc.quantidade from public.estoque_mesas_receitas rc
    join public.estoque_mesas_itens e on e.id = rc.item_id
    where rc.product_id = p_product and e.tenant_id = p_tenant
    for update of e
  loop
    update public.estoque_mesas_itens set saldo = saldo + p_qtd * r.quantidade, atualizado_em = now()
      where id = r.id returning saldo into v_saldo;
    insert into public.estoque_mesas_movs (tenant_id, item_id, tipo, qtd, saldo, criado_por)
      values (p_tenant, r.id, p_tipo, p_qtd * r.quantidade, v_saldo, auth.uid());
  end loop;
end $$;
revoke all on function app.estoque_mexer(uuid, uuid, numeric, text) from public, anon, authenticated;

-- Itens dos pedidos: lançou baixa, tirou volta, mudou a quantidade ajusta. Pedido cancelado não conta.
create or replace function app.trg_estoque_item() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_status text;
begin
  if tg_op = 'INSERT' then
    select status into v_status from public.orders where id = new.order_id;
    if v_status is distinct from 'cancelado' then perform app.estoque_mexer(new.tenant_id, new.product_id, -new.quantidade, 'venda'); end if;
  elsif tg_op = 'DELETE' then
    select status into v_status from public.orders where id = old.order_id;
    if v_status is distinct from 'cancelado' then perform app.estoque_mexer(old.tenant_id, old.product_id, old.quantidade, 'devolucao'); end if;
  elsif new.quantidade <> old.quantidade or new.product_id is distinct from old.product_id then
    select status into v_status from public.orders where id = new.order_id;
    if v_status is distinct from 'cancelado' then
      perform app.estoque_mexer(old.tenant_id, old.product_id, old.quantidade, 'devolucao');
      perform app.estoque_mexer(new.tenant_id, new.product_id, -new.quantidade, 'venda');
    end if;
  end if;
  return null;
end $$;
drop trigger if exists estoque_item on public.order_items;
create trigger estoque_item after insert or delete or update of quantidade, product_id on public.order_items
  for each row execute function app.trg_estoque_item();

create or replace function app.trg_estoque_pedido() returns trigger
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  if new.status = 'cancelado' and old.status <> 'cancelado' then
    for r in select product_id, quantidade from public.order_items where order_id = new.id loop
      perform app.estoque_mexer(new.tenant_id, r.product_id, r.quantidade, 'devolucao');
    end loop;
  elsif old.status = 'cancelado' and new.status <> 'cancelado' then
    for r in select product_id, quantidade from public.order_items where order_id = new.id loop
      perform app.estoque_mexer(new.tenant_id, r.product_id, -r.quantidade, 'venda');
    end loop;
  end if;
  return null;
end $$;
drop trigger if exists estoque_pedido on public.orders;
create trigger estoque_pedido after update of status on public.orders
  for each row execute function app.trg_estoque_pedido();

-- Fichas do caixa também baixam (e voltam se a ficha for cancelada).
create or replace function app.trg_estoque_ficha() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if new.status <> 'cancelada' then perform app.estoque_mexer(new.tenant_id, new.product_id, -1, 'venda'); end if;
  elsif new.status = 'cancelada' and old.status <> 'cancelada' then
    perform app.estoque_mexer(new.tenant_id, new.product_id, 1, 'devolucao');
  end if;
  return null;
end $$;
drop trigger if exists estoque_ficha on public.fichas;
create trigger estoque_ficha after insert or update of status on public.fichas
  for each row execute function app.trg_estoque_ficha();

-- Criar/editar item (nome, unidade, mínimo e quais pratos gastam). p_receita: [{product_id, quantidade}]
create or replace function public.estoque_salvar(p_tenant uuid, p_id uuid, p_nome text, p_unidade text, p_minimo numeric, p_saldo_inicial numeric, p_receita jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid := p_id; v_ini numeric := coalesce(p_saldo_inicial, 0);
begin
  if not app.has_role(p_tenant, '{dono,gerente}') or not app.tenant_active(p_tenant) then raise exception 'sem permissão' using errcode = '42501'; end if;
  if p_receita is not null and jsonb_typeof(p_receita) <> 'array' then raise exception 'receita_invalida' using errcode = '23514'; end if;
  if v_ini < 0 or v_ini >= 1000000 then raise exception 'saldo_invalido' using errcode = '23514'; end if;
  if v_id is null then
    insert into public.estoque_mesas_itens (tenant_id, nome, unidade, minimo, saldo)
      values (p_tenant, btrim(p_nome), coalesce(nullif(btrim(p_unidade), ''), 'un'), greatest(coalesce(p_minimo, 0), 0), v_ini)
      returning id into v_id;
    if v_ini <> 0 then
      insert into public.estoque_mesas_movs (tenant_id, item_id, tipo, qtd, saldo, criado_por) values (p_tenant, v_id, 'inicio', v_ini, v_ini, auth.uid());
    end if;
  else
    update public.estoque_mesas_itens set nome = btrim(p_nome), unidade = coalesce(nullif(btrim(p_unidade), ''), 'un'),
      minimo = greatest(coalesce(p_minimo, 0), 0), atualizado_em = now()
      where id = v_id and tenant_id = p_tenant;
    if not found then raise exception 'item_nao_encontrado' using errcode = 'P0002'; end if;
  end if;
  if p_receita is not null then
    delete from public.estoque_mesas_receitas where item_id = v_id;
    insert into public.estoque_mesas_receitas (tenant_id, item_id, product_id, quantidade)
      select p_tenant, v_id, x.product_id, x.quantidade
      from jsonb_to_recordset(p_receita) as x(product_id uuid, quantidade numeric)
      join public.products p on p.id = x.product_id and p.tenant_id = p_tenant
      where x.quantidade > 0 and x.quantidade <= 1000
      on conflict (item_id, product_id) do update set quantidade = excluded.quantidade;
  end if;
  return v_id;
end $$;

-- Chegou mercadoria (+), perda (-) ou contagem (diz quanto tem de verdade; grava a diferença).
create or replace function public.estoque_movimentar(p_tenant uuid, p_item uuid, p_tipo text, p_qtd numeric, p_obs text default null)
returns numeric language plpgsql security definer set search_path = public as $$
declare v_saldo numeric; v_dif numeric;
begin
  if not app.has_role(p_tenant, '{dono,gerente}') or not app.tenant_active(p_tenant) then raise exception 'sem permissão' using errcode = '42501'; end if;
  if p_tipo not in ('entrada', 'perda', 'contagem') or p_qtd is null or p_qtd < 0 or p_qtd >= 1000000 then raise exception 'movimento_invalido' using errcode = '23514'; end if;
  select saldo into v_saldo from public.estoque_mesas_itens where id = p_item and tenant_id = p_tenant for update;
  if not found then raise exception 'item_nao_encontrado' using errcode = 'P0002'; end if;
  v_dif := case p_tipo when 'entrada' then p_qtd when 'perda' then -p_qtd else p_qtd - v_saldo end;
  update public.estoque_mesas_itens set saldo = saldo + v_dif, atualizado_em = now(),
    contado_em = case when p_tipo = 'contagem' then now() else contado_em end
    where id = p_item returning saldo into v_saldo;
  insert into public.estoque_mesas_movs (tenant_id, item_id, tipo, qtd, saldo, obs, criado_por)
    values (p_tenant, p_item, p_tipo, v_dif, v_saldo, nullif(left(btrim(coalesce(p_obs, '')), 120), ''), auth.uid());
  return v_saldo;
end $$;

create or replace function public.estoque_apagar(p_tenant uuid, p_item uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not app.has_role(p_tenant, '{dono,gerente}') then raise exception 'sem permissão' using errcode = '42501'; end if;
  delete from public.estoque_mesas_itens where id = p_item and tenant_id = p_tenant;
end $$;

revoke all on function public.estoque_salvar(uuid, uuid, text, text, numeric, numeric, jsonb) from public, anon;
revoke all on function public.estoque_movimentar(uuid, uuid, text, numeric, text) from public, anon;
revoke all on function public.estoque_apagar(uuid, uuid) from public, anon;
grant execute on function public.estoque_salvar(uuid, uuid, text, text, numeric, numeric, jsonb) to authenticated;
grant execute on function public.estoque_movimentar(uuid, uuid, text, numeric, text) to authenticated;
grant execute on function public.estoque_apagar(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 3) Nota fiscal (NFC-e): só a configuração, emissão desligada até o contador passar os dados
-- ---------------------------------------------------------------------------
create table if not exists public.nfce_config (
  tenant_id uuid primary key references public.tenants (id) on delete cascade,
  cnpj text check (cnpj is null or cnpj ~ '^[0-9]{14}$'),
  inscricao_estadual text check (inscricao_estadual is null or char_length(inscricao_estadual) <= 20),
  razao_social text check (razao_social is null or char_length(razao_social) <= 120),
  regime text check (regime is null or regime in ('simples', 'simples_excesso', 'normal', 'mei')),
  serie int check (serie is null or serie between 1 and 999),
  proximo_numero int check (proximo_numero is null or proximo_numero between 1 and 999999999),
  csc_id text check (csc_id is null or csc_id ~ '^[0-9]{1,6}$'),
  csc text check (csc is null or char_length(csc) between 16 and 36),
  ambiente text not null default 'homologacao' check (ambiente in ('homologacao', 'producao')),
  ligada boolean not null default false,
  atualizado_em timestamptz not null default now()
);
alter table public.nfce_config enable row level security;
revoke all on public.nfce_config from anon, authenticated;
grant select, insert, update on public.nfce_config to authenticated;
drop policy if exists nfce_config_dono on public.nfce_config;
create policy nfce_config_dono on public.nfce_config for all to authenticated
  using (app.has_role(tenant_id, '{dono}'))
  with check (app.has_role(tenant_id, '{dono}') and ligada = false); -- só liga depois de testada com a emissora

-- O dono/gerente escolhe a área da categoria (e o "imprime na cozinha", que a tela já mostrava).
grant update (area_cozinha, imprimir_cozinha) on public.categories to authenticated;

commit;

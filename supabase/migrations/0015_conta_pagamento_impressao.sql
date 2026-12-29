-- Queiroz Gestão · correções da revisão de 29/12 (Espetaria do Fabinho)
--  1) a conta da mesa não fecha sozinha enquanto ainda deve (QR lido 3 h depois / "conta" atendida);
--  2) pagamento: trava contra lançar duas vezes (chave por toque), fila por mesa e valor nunca acima do que falta;
--     desfazer pagamento deixa registro, e dono/gerente desfazem também depois de a mesa fechar;
--  3) impressora: o pedido só sai da fila quando o computador confirma que imprimiu; sinal de vida da impressora;
--  4) pedido: trava contra lançar duas vezes (chave por toque);
-- Tudo é compatível com as telas antigas: sem chave, sem confirmação, funciona como antes.
begin;

-- ---------------------------------------------------------------------------
-- 1) Conta em aberto
-- ---------------------------------------------------------------------------
create or replace function app.sessao_em_aberto(p_sessao uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((
    select case when app.has_feature(s.tenant_id, 'pagamentos') then
        coalesce((select sum(o.total) from public.orders o where o.session_id = s.id and o.status <> 'cancelado'), 0)
        - coalesce((select sum(p.valor) from public.pagamentos p where p.session_id = s.id and p.status = 'confirmado'), 0) > 0.009
      else exists (select 1 from public.orders o where o.session_id = s.id and o.status <> 'cancelado' and o.pago_em is null and o.total > 0)
    end
    from public.sessions s where s.id = p_sessao
  ), false);
$$;
revoke all on function app.sessao_em_aberto(uuid) from public, anon;
grant execute on function app.sessao_em_aberto(uuid) to authenticated, service_role;

-- QR lido (ou garçom chamado) depois de 3 h parado: só começa conta nova se a antiga não deve nada
create or replace function public.registrar_presenca(p_token text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_mesa public.tables%rowtype;
  v_sessao uuid;
begin
  select * into v_mesa from public.tables where token_publico = p_token and ativa;
  if not found or not app.tenant_active(v_mesa.tenant_id) then return null; end if;

  select id into v_sessao from public.sessions
  where table_id = v_mesa.id and encerrada_em is null
    and (ultima_atividade > now() - interval '3 hours' or app.sessao_em_aberto(id))
  order by iniciada_em desc limit 1;

  if v_sessao is null then
    update public.sessions set encerrada_em = now()
    where table_id = v_mesa.id and encerrada_em is null and not app.sessao_em_aberto(id);
    insert into public.sessions (tenant_id, table_id) values (v_mesa.tenant_id, v_mesa.id) returning id into v_sessao;
  else
    update public.sessions set ultima_atividade = now() where id = v_sessao;
  end if;
  return v_sessao;
end $$;

-- "Pediu a conta" marcado como atendido: libera a mesa só se já está paga
create or replace function app.trg_calls_fecha_sessao()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.tipo = 'conta' and new.status = 'atendido' and old.status <> 'atendido' then
    update public.sessions set encerrada_em = now()
    where table_id = new.table_id and encerrada_em is null and not app.sessao_em_aberto(id);
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- 2) Pagamento: chave por toque, uma mesa por vez, nunca acima do que falta
-- ---------------------------------------------------------------------------
alter table public.pagamentos add column if not exists chave uuid;
create unique index if not exists pagamentos_chave on public.pagamentos (tenant_id, chave) where chave is not null;
alter table public.pagamentos add column if not exists cancelado_em timestamptz;
alter table public.pagamentos add column if not exists cancelado_por uuid references auth.users (id) on delete set null;

create or replace function public.registrar_pagamento_mesa(p_table uuid, p_pagamentos jsonb)
returns numeric language plpgsql security definer set search_path = public as $$
declare v_tenant uuid; v_sessao uuid; v_total numeric; v_pago numeric; v_soma numeric;
begin
  select tenant_id into v_tenant from public.tables where id = p_table;
  if v_tenant is null then raise exception 'mesa_nao_encontrada' using errcode = 'P0002'; end if;
  if not app.has_role(v_tenant, '{dono,gerente,garcom}') then raise exception 'sem permissão' using errcode = '42501'; end if;
  if not app.has_feature(v_tenant, 'pagamentos') then raise exception 'recurso_indisponivel_no_plano: pagamentos' using errcode = '42501'; end if;
  select id into v_sessao from public.sessions where table_id = p_table and encerrada_em is null order by iniciada_em desc limit 1 for update;
  if v_sessao is null then raise exception 'mesa_sem_conta' using errcode = 'P0002'; end if;
  v_soma := app.somar_pagamentos(p_pagamentos);
  select coalesce(sum(o.total), 0) into v_total from public.orders o where o.session_id = v_sessao and o.status <> 'cancelado';
  select coalesce(sum(valor), 0) into v_pago from public.pagamentos where session_id = v_sessao and status = 'confirmado';

  -- o mesmo toque chegou de novo (internet caiu na resposta): não lança outra vez
  if exists (
    select 1 from jsonb_to_recordset(p_pagamentos) x(chave uuid)
    join public.pagamentos p on p.tenant_id = v_tenant and p.chave = x.chave
    where x.chave is not null
  ) then
    return greatest(v_total - v_pago, 0);
  end if;

  -- nem em dinheiro passa do que falta (o que o cliente entregou a mais vai em "recebido" e vira troco)
  if v_pago + v_soma > v_total + 0.009 then
    raise exception 'pagamento_maior_que_total' using errcode = '23514';
  end if;
  insert into public.pagamentos (tenant_id, session_id, metodo, valor, recebido, criado_por, cliente, chave)
  select v_tenant, v_sessao, x.metodo, round(x.valor, 2), x.recebido, auth.uid(), nullif(left(trim(x.cliente), 30), ''), x.chave
  from jsonb_to_recordset(p_pagamentos) as x(metodo text, valor numeric, recebido numeric, cliente text, chave uuid);
  return greatest(v_total - v_pago - v_soma, 0);
end $$;

-- desfazer: garçom só com a mesa aberta; dono e gerente também depois de fechada. Sempre fica registro.
create or replace function public.estornar_pagamento(p_pagamento uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_tenant uuid; v_aberta boolean; p public.pagamentos%rowtype;
begin
  select * into p from public.pagamentos where id = p_pagamento and status = 'confirmado' and session_id is not null for update;
  if not found then raise exception 'pagamento_nao_encontrado' using errcode = 'P0002'; end if;
  v_tenant := p.tenant_id;
  select s.encerrada_em is null into v_aberta from public.sessions s where s.id = p.session_id;
  if coalesce(v_aberta, false) then
    if not app.has_role(v_tenant, '{dono,gerente,garcom}') then raise exception 'sem permissão' using errcode = '42501'; end if;
  elsif not app.has_role(v_tenant, '{dono,gerente}') then
    raise exception 'pagamento_nao_encontrado' using errcode = 'P0002';
  end if;
  update public.pagamentos set status = 'cancelado', cancelado_em = now(), cancelado_por = auth.uid() where id = p_pagamento;
  insert into public.audit_log (actor, tenant_id, acao, detalhes)
  values (auth.uid(), v_tenant, 'pagamento_desfeito', jsonb_build_object(
    'pagamento_id', p.id, 'session_id', p.session_id, 'metodo', p.metodo, 'valor', p.valor,
    'cliente', p.cliente, 'lancado_em', p.criado_em, 'lancado_por', p.criado_por, 'mesa_aberta', coalesce(v_aberta, false)));
end $$;
revoke all on function public.estornar_pagamento(uuid) from public, anon;
grant execute on function public.estornar_pagamento(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 4) Pedido: chave por toque
-- ---------------------------------------------------------------------------
alter table public.orders add column if not exists chave uuid;
create unique index if not exists orders_chave on public.orders (tenant_id, chave) where chave is not null;

drop function if exists public.criar_pedido(uuid, jsonb, text);
create function public.criar_pedido(p_table uuid, p_itens jsonb, p_observacao text default null, p_chave uuid default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_tenant uuid;
  v_sessao uuid;
  v_pedido uuid;
  v_qtd_itens int;
  v_validos int;
begin
  select tenant_id into v_tenant from public.tables where id = p_table and ativa;
  if v_tenant is null then raise exception 'mesa_nao_encontrada' using errcode = 'P0002'; end if;
  if not app.has_role(v_tenant, '{dono,gerente,garcom}') then
    raise exception 'sem permissão' using errcode = '42501';
  end if;
  if not app.has_feature(v_tenant, 'pedidos') then
    raise exception 'recurso_indisponivel_no_plano: pedidos' using errcode = '42501';
  end if;

  -- o mesmo toque chegou de novo: devolve o pedido que já entrou
  if p_chave is not null then
    select id into v_pedido from public.orders where tenant_id = v_tenant and chave = p_chave;
    if v_pedido is not null then return v_pedido; end if;
  end if;

  if p_observacao is not null and char_length(p_observacao) > 200 then
    raise exception 'pedido_invalido' using errcode = '23514';
  end if;
  if jsonb_typeof(p_itens) <> 'array' then raise exception 'pedido_invalido' using errcode = '23514'; end if;
  v_qtd_itens := jsonb_array_length(p_itens);
  if v_qtd_itens < 1 or v_qtd_itens > 50 then raise exception 'pedido_invalido' using errcode = '23514'; end if;

  select count(*) into v_validos
  from jsonb_to_recordset(p_itens) as i(product_id uuid, quantidade int, observacao text, cliente text)
  join public.products p on p.id = i.product_id and p.tenant_id = v_tenant and p.disponivel
  where i.quantidade between 1 and 50 and (i.observacao is null or char_length(i.observacao) <= 200)
    and (i.cliente is null or char_length(trim(i.cliente)) <= 30);
  if v_validos <> v_qtd_itens then raise exception 'item_invalido' using errcode = '23514'; end if;

  select id into v_sessao from public.sessions where table_id = p_table and encerrada_em is null order by iniciada_em desc limit 1;
  if v_sessao is null then
    insert into public.sessions (tenant_id, table_id) values (v_tenant, p_table) returning id into v_sessao;
  else
    update public.sessions set ultima_atividade = now() where id = v_sessao;
  end if;

  begin
    insert into public.orders (tenant_id, table_id, session_id, criado_por, observacao, chave)
    values (v_tenant, p_table, v_sessao, auth.uid(), nullif(trim(p_observacao), ''), p_chave)
    returning id into v_pedido;
  exception when unique_violation then
    -- dois toques iguais ao mesmo tempo: o outro já gravou
    select id into v_pedido from public.orders where tenant_id = v_tenant and chave = p_chave;
    return v_pedido;
  end;

  insert into public.order_items (tenant_id, order_id, product_id, nome, preco, quantidade, observacao, cliente)
  select v_tenant, v_pedido, p.id, p.nome, p.preco, i.quantidade, nullif(trim(i.observacao), ''), nullif(trim(i.cliente), '')
  from jsonb_to_recordset(p_itens) as i(product_id uuid, quantidade int, observacao text, cliente text)
  join public.products p on p.id = i.product_id;

  update public.orders o set total = (select coalesce(sum(preco * quantidade), 0) from public.order_items where order_id = v_pedido)
  where o.id = v_pedido;
  return v_pedido;
end $$;
revoke all on function public.criar_pedido(uuid, jsonb, text, uuid) from public, anon;
grant execute on function public.criar_pedido(uuid, jsonb, text, uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 3) Impressora: confirmação de impressão e sinal de vida
-- ---------------------------------------------------------------------------
create table if not exists public.impressao_pendente (
  order_id uuid not null references public.orders (id) on delete cascade,
  area text not null default '',
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  pego_em timestamptz not null default now(),
  tentativas int not null default 1,
  confirmado_em timestamptz,
  primary key (order_id, area)
);
create index if not exists impressao_pendente_fila on public.impressao_pendente (tenant_id, pego_em) where confirmado_em is null;
alter table public.impressao_pendente enable row level security;

create table if not exists public.impressora_sinal (
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  area text not null default '',
  visto_em timestamptz not null default now(),
  primary key (tenant_id, area)
);
alter table public.impressora_sinal enable row level security;
revoke all on public.impressao_pendente, public.impressora_sinal from anon, authenticated;

-- Pega a fila como antes, mas guarda o que foi entregue: se o computador não confirmar em 1 minuto
-- (internet caiu, página recarregou, deu erro), o pedido volta para a fila (até 3 vezes).
create or replace function public.pegar_para_imprimir_confirmando(p_tenant uuid, p_area text default null, p_atraso integer default 0, p_extras boolean default true)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_area text := left(btrim(coalesce(p_area, '')), 20);
  v_fila jsonb;
begin
  if not app.has_role(p_tenant, '{dono,gerente,garcom,cozinha}') then raise exception 'sem permissão' using errcode = '42501'; end if;

  insert into public.impressora_sinal (tenant_id, area, visto_em) values (p_tenant, v_area, now())
  on conflict (tenant_id, area) do update set visto_em = now() where public.impressora_sinal.visto_em < now() - interval '15 seconds';

  -- devolve para a fila o que foi pego e não confirmado
  with voltam as (
    select ip.order_id from public.impressao_pendente ip
    join public.orders o on o.id = ip.order_id
    where ip.tenant_id = p_tenant and ip.area = v_area and ip.confirmado_em is null and ip.tentativas < 3
      and ip.pego_em < now() - interval '60 seconds'
      and o.status = 'novo' and o.criado_em > now() - interval '3 hours'
    for update of ip skip locked
  )
  update public.orders o set
    impresso_em = case when v_area = '' then null else o.impresso_em end,
    areas_impressas = case when v_area = '' then o.areas_impressas else array_remove(o.areas_impressas, v_area) end
  from voltam v where o.id = v.order_id;

  if v_area = '' then
    v_fila := public.pegar_para_imprimir(p_tenant, p_atraso);
  else
    v_fila := public.pegar_area_para_imprimir(p_tenant, v_area, p_atraso, p_extras);
  end if;

  insert into public.impressao_pendente (order_id, area, tenant_id)
  select (x #>> '{}')::uuid, v_area, p_tenant from jsonb_array_elements(coalesce(v_fila -> 'pedidos', '[]')) x
  on conflict (order_id, area) do update set pego_em = now(), confirmado_em = null,
    tentativas = public.impressao_pendente.tentativas + 1;

  return v_fila;
end $$;

create or replace function public.confirmar_impressao(p_tenant uuid, p_pedidos uuid[], p_area text default null)
returns integer language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not app.has_role(p_tenant, '{dono,gerente,garcom,cozinha}') then raise exception 'sem permissão' using errcode = '42501'; end if;
  update public.impressao_pendente set confirmado_em = now()
  where tenant_id = p_tenant and area = left(btrim(coalesce(p_area, '')), 20) and order_id = any (coalesce(p_pedidos, '{}')) and confirmado_em is null;
  get diagnostics n = row_count;
  return n;
end $$;

-- Para o salão: a impressora está viva? tem pedido que não saiu?
create or replace function public.status_impressora(p_tenant uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_visto timestamptz; v_pendentes int; v_recentes int;
begin
  if not app.has_role(p_tenant, '{dono,gerente,garcom,cozinha}') then raise exception 'sem permissão' using errcode = '42501'; end if;
  select max(visto_em) into v_visto from public.impressora_sinal where tenant_id = p_tenant;
  if v_visto is null or v_visto < now() - interval '12 hours' then
    return jsonb_build_object('usa', false);
  end if;
  select count(*) into v_pendentes from public.orders o
  where o.tenant_id = p_tenant and o.status = 'novo'
    and o.criado_em > now() - interval '3 hours' and o.criado_em < now() - interval '2 minutes'
    and (o.impresso_em is null or exists (
      select 1 from public.impressao_pendente ip
      where ip.order_id = o.id and ip.confirmado_em is null and ip.pego_em < now() - interval '90 seconds'));
  -- casa em movimento (pedido nos últimos 30 min): só então "impressora parada" é aviso
  select count(*) into v_recentes from public.orders o where o.tenant_id = p_tenant and o.criado_em > now() - interval '30 minutes';
  return jsonb_build_object('usa', true, 'visto_em', v_visto, 'pendentes', v_pendentes, 'recentes', v_recentes,
    'parada_seg', extract(epoch from (now() - v_visto))::int);
end $$;

revoke all on function public.pegar_para_imprimir_confirmando(uuid, text, integer, boolean), public.confirmar_impressao(uuid, uuid[], text),
  public.status_impressora(uuid) from public, anon;
grant execute on function public.pegar_para_imprimir_confirmando(uuid, text, integer, boolean), public.confirmar_impressao(uuid, uuid[], text),
  public.status_impressora(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 12) Chamar garçom: o Wi-Fi do bar é um IP só para todo mundo; dois celulares da mesma mesa
--     chamando juntos recebem o mesmo chamado (antes o segundo via erro)
-- ---------------------------------------------------------------------------
create or replace function public.criar_chamado(p_token text, p_tipo public.chamado_tipo_t, p_ip_hash text)
returns table (id uuid, status public.chamado_status_t, tipo public.chamado_tipo_t, criado_em timestamptz)
language plpgsql security definer set search_path = public as $$
declare
  v_mesa public.tables%rowtype;
  v_recentes int;
begin
  select * into v_mesa from public.tables t where t.token_publico = p_token and t.ativa;
  if not found then raise exception 'mesa_nao_encontrada' using errcode = 'P0002'; end if;
  if not app.has_feature(v_mesa.tenant_id, 'chamar_garcom') then
    raise exception 'estabelecimento_inativo' using errcode = '42501';
  end if;

  return query
    select c.id, c.status, c.tipo, c.criado_em from public.calls c
    where c.table_id = v_mesa.id and c.status in ('aberto', 'a_caminho') limit 1;
  if found then return; end if;

  select count(*) into v_recentes from public.calls c
  where c.table_id = v_mesa.id and c.criado_em > now() - interval '5 minutes';
  if v_recentes >= 3 then raise exception 'muitos_chamados' using errcode = 'P0001'; end if;

  if p_ip_hash is not null then
    select count(*) into v_recentes from public.calls c
    where c.tenant_id = v_mesa.tenant_id and c.ip_hash = p_ip_hash and c.criado_em > now() - interval '5 minutes';
    if v_recentes >= 20 then raise exception 'muitos_chamados' using errcode = 'P0001'; end if;
  end if;

  perform public.registrar_presenca(p_token);

  begin
    return query
      insert into public.calls as c (tenant_id, table_id, tipo, ip_hash)
      values (v_mesa.tenant_id, v_mesa.id, p_tipo, p_ip_hash)
      returning c.id, c.status, c.tipo, c.criado_em;
  exception when unique_violation then
    return query
      select c.id, c.status, c.tipo, c.criado_em from public.calls c
      where c.table_id = v_mesa.id and c.status in ('aberto', 'a_caminho') limit 1;
  end;
end $$;
revoke all on function public.criar_chamado(text, public.chamado_tipo_t, text) from public, anon, authenticated;
grant execute on function public.criar_chamado(text, public.chamado_tipo_t, text) to service_role;

commit;

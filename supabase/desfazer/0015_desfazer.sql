-- Desfaz a 0015 (volta as funções como estavam antes de 29/12). As colunas e tabelas novas ficam
-- (vazias, não atrapalham). Rode só se a publicação de 29/12 precisar voltar atrás, junto com o rollback da Vercel.
begin;
drop function if exists public.pegar_para_imprimir_confirmando(uuid, text, integer, boolean);
drop function if exists public.confirmar_impressao(uuid, uuid[], text);
drop function if exists public.status_impressora(uuid);
drop function if exists public.criar_pedido(uuid, jsonb, text, uuid);
create or replace function public.criar_pedido(p_table uuid, p_itens jsonb, p_observacao text default null)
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
  if p_observacao is not null and char_length(p_observacao) > 200 then
    raise exception 'pedido_invalido' using errcode = '23514';
  end if;
  if jsonb_typeof(p_itens) <> 'array' then raise exception 'pedido_invalido' using errcode = '23514'; end if;
  v_qtd_itens := jsonb_array_length(p_itens);
  if v_qtd_itens < 1 or v_qtd_itens > 50 then raise exception 'pedido_invalido' using errcode = '23514'; end if;

  -- todos os produtos precisam ser deste estabelecimento e estar disponíveis
  select count(*) into v_validos
  from jsonb_to_recordset(p_itens) as i(product_id uuid, quantidade int, observacao text, cliente text)
  join public.products p on p.id = i.product_id and p.tenant_id = v_tenant and p.disponivel
  where i.quantidade between 1 and 50 and (i.observacao is null or char_length(i.observacao) <= 200)
    and (i.cliente is null or char_length(trim(i.cliente)) <= 30);
  if v_validos <> v_qtd_itens then raise exception 'item_invalido' using errcode = '23514'; end if;

  -- mesa passa a ficar ocupada (abre a sessão se não houver)
  select id into v_sessao from public.sessions where table_id = p_table and encerrada_em is null order by iniciada_em desc limit 1;
  if v_sessao is null then
    insert into public.sessions (tenant_id, table_id) values (v_tenant, p_table) returning id into v_sessao;
  else
    update public.sessions set ultima_atividade = now() where id = v_sessao;
  end if;

  insert into public.orders (tenant_id, table_id, session_id, criado_por, observacao)
  values (v_tenant, p_table, v_sessao, auth.uid(), nullif(trim(p_observacao), ''))
  returning id into v_pedido;

  insert into public.order_items (tenant_id, order_id, product_id, nome, preco, quantidade, observacao, cliente)
  select v_tenant, v_pedido, p.id, p.nome, p.preco, i.quantidade, nullif(trim(i.observacao), ''), nullif(trim(i.cliente), '')
  from jsonb_to_recordset(p_itens) as i(product_id uuid, quantidade int, observacao text, cliente text)
  join public.products p on p.id = i.product_id;

  update public.orders o set total = (select coalesce(sum(preco * quantidade), 0) from public.order_items where order_id = v_pedido)
  where o.id = v_pedido;
  return v_pedido;
end $$;
revoke all on function public.criar_pedido(uuid, jsonb, text) from public, anon;
grant execute on function public.criar_pedido(uuid, jsonb, text) to authenticated, service_role;
create or replace function public.registrar_presenca(p_token text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_mesa public.tables%rowtype;
  v_sessao uuid;
begin
  select * into v_mesa from public.tables where token_publico = p_token and ativa;
  if not found or not app.tenant_active(v_mesa.tenant_id) then return null; end if;

  select id into v_sessao from public.sessions
  where table_id = v_mesa.id and encerrada_em is null and ultima_atividade > now() - interval '3 hours'
  order by iniciada_em desc limit 1;

  if v_sessao is null then
    update public.sessions set encerrada_em = now() where table_id = v_mesa.id and encerrada_em is null;
    insert into public.sessions (tenant_id, table_id) values (v_mesa.tenant_id, v_mesa.id) returning id into v_sessao;
  else
    update public.sessions set ultima_atividade = now() where id = v_sessao;
  end if;
  return v_sessao;
end $$;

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

  -- já existe um chamado aberto? devolve ele (1 por mesa por vez)
  return query
    select c.id, c.status, c.tipo, c.criado_em from public.calls c
    where c.table_id = v_mesa.id and c.status in ('aberto', 'a_caminho') limit 1;
  if found then return; end if;

  -- no máximo 3 chamados por mesa a cada 5 minutos
  select count(*) into v_recentes from public.calls c
  where c.table_id = v_mesa.id and c.criado_em > now() - interval '5 minutes';
  if v_recentes >= 3 then raise exception 'muitos_chamados' using errcode = 'P0001'; end if;

  -- e no máximo 6 por aparelho/IP no estabelecimento (evita alguém chamar de todas as mesas)
  if p_ip_hash is not null then
    select count(*) into v_recentes from public.calls c
    where c.tenant_id = v_mesa.tenant_id and c.ip_hash = p_ip_hash and c.criado_em > now() - interval '5 minutes';
    if v_recentes >= 6 then raise exception 'muitos_chamados' using errcode = 'P0001'; end if;
  end if;

  perform public.registrar_presenca(p_token);

  return query
    insert into public.calls as c (tenant_id, table_id, tipo, ip_hash)
    values (v_mesa.tenant_id, v_mesa.id, p_tipo, p_ip_hash)
    returning c.id, c.status, c.tipo, c.criado_em;
end $$;

create or replace function app.trg_calls_fecha_sessao()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.tipo = 'conta' and new.status = 'atendido' and old.status <> 'atendido' then
    update public.sessions set encerrada_em = now()
    where table_id = new.table_id and encerrada_em is null;
  end if;
  return new;
end $$;

create or replace function public.registrar_pagamento_mesa(p_table uuid, p_pagamentos jsonb)
returns numeric language plpgsql security definer set search_path = public as $$
declare v_tenant uuid; v_sessao uuid; v_total numeric; v_pago numeric;
begin
  select tenant_id into v_tenant from public.tables where id = p_table;
  if v_tenant is null then raise exception 'mesa_nao_encontrada' using errcode = 'P0002'; end if;
  if not app.has_role(v_tenant, '{dono,gerente,garcom}') then raise exception 'sem permissão' using errcode = '42501'; end if;
  if not app.has_feature(v_tenant, 'pagamentos') then raise exception 'recurso_indisponivel_no_plano: pagamentos' using errcode = '42501'; end if;
  select id into v_sessao from public.sessions where table_id = p_table and encerrada_em is null order by iniciada_em desc limit 1;
  if v_sessao is null then raise exception 'mesa_sem_conta' using errcode = 'P0002'; end if;
  perform app.somar_pagamentos(p_pagamentos);
  select coalesce(sum(o.total), 0) into v_total from public.orders o where o.session_id = v_sessao and o.status <> 'cancelado';
  select coalesce(sum(valor), 0) into v_pago from public.pagamentos where session_id = v_sessao and status = 'confirmado';
  if v_pago + app.somar_pagamentos(p_pagamentos) > v_total + 0.009
     and not exists (select 1 from jsonb_to_recordset(p_pagamentos) x(metodo text) where x.metodo = 'dinheiro') then
    raise exception 'pagamento_maior_que_total' using errcode = '23514';
  end if;
  insert into public.pagamentos (tenant_id, session_id, metodo, valor, recebido, criado_por, cliente)
  select v_tenant, v_sessao, x.metodo, round(x.valor, 2), x.recebido, auth.uid(), nullif(left(trim(x.cliente), 30), '')
  from jsonb_to_recordset(p_pagamentos) as x(metodo text, valor numeric, recebido numeric, cliente text);
  return greatest(v_total - v_pago - app.somar_pagamentos(p_pagamentos), 0);
end $$;

create or replace function public.estornar_pagamento(p_pagamento uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_tenant uuid; v_sessao uuid;
begin
  select p.tenant_id, p.session_id into v_tenant, v_sessao from public.pagamentos p
  join public.sessions s on s.id = p.session_id and s.encerrada_em is null
  where p.id = p_pagamento and p.status = 'confirmado';
  if v_tenant is null then raise exception 'pagamento_nao_encontrado' using errcode = 'P0002'; end if;
  if not app.has_role(v_tenant, '{dono,gerente,garcom}') then raise exception 'sem permissão' using errcode = '42501'; end if;
  update public.pagamentos set status = 'cancelado' where id = p_pagamento;
end $$;
revoke all on function public.criar_chamado(text, public.chamado_tipo_t, text) from public, anon, authenticated;
grant execute on function public.criar_chamado(text, public.chamado_tipo_t, text) to service_role;
commit;

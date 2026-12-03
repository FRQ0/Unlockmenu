-- Unlock Menu · conta separada por cliente na mesa + fichas impressas na impressora da cozinha
--  * cada item do pedido pode ter o nome de quem pediu (order_items.cliente);
--  * cada pagamento pode dizer de quem foi (pagamentos.cliente / cobrancas.cliente);
--  * venda de fichas pode pedir para sair na impressora da cozinha (vendas.imprimir_cozinha);
--    a tela da Cozinha "pega" a venda de forma atômica (impressa_em) para nunca imprimir em dobro.

alter table public.order_items add column cliente text check (cliente is null or char_length(cliente) between 1 and 30);
alter table public.pagamentos add column cliente text check (cliente is null or char_length(cliente) between 1 and 30);
alter table public.cobrancas add column cliente text check (cliente is null or char_length(cliente) between 1 and 30);
alter table public.vendas
  add column imprimir_cozinha boolean not null default false,
  add column impressa_em timestamptz;
create index vendas_fila_impressao on public.vendas (tenant_id, criado_em) where imprimir_cozinha and impressa_em is null;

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

create or replace function public.confirmar_cobranca(p_id uuid, p_metodo text, p_transaction_nsu text, p_aut text, p_slug text, p_receipt text)
returns text language plpgsql security definer set search_path = public as $$
declare c public.cobrancas%rowtype;
begin
  select * into c from public.cobrancas where id = p_id for update;
  if not found then return 'nao_encontrada'; end if;
  if c.status <> 'pendente' then return c.status; end if;
  update public.cobrancas set
    status = case when c.origem = 'mesa' then 'usada' else 'paga' end,
    metodo = coalesce(case when p_metodo in ('pix', 'debito', 'credito') then p_metodo end, c.metodo, 'credito'),
    transaction_nsu = left(p_transaction_nsu, 80), aut = left(p_aut, 40), invoice_slug = left(p_slug, 80), receipt_url = left(p_receipt, 500),
    pago_em = now()
  where id = p_id;
  if c.origem = 'mesa' then
    insert into public.pagamentos (tenant_id, session_id, metodo, valor, criado_por, cobranca_id, cliente)
    select c.tenant_id, c.session_id, x.metodo, c.valor, c.criado_por, c.id, c.cliente from public.cobrancas x where x.id = p_id;
  end if;
  return case when c.origem = 'mesa' then 'usada' else 'paga' end;
end $$;

-- A Cozinha pega as fichas que esperam impressão (só um aparelho consegue pegar cada venda)
create or replace function public.pegar_fichas_para_imprimir(p_tenant uuid)
returns table (venda_id uuid, criado_em timestamptz, codigo text, nome text)
language plpgsql security definer set search_path = public as $$
begin
  if not app.has_role(p_tenant, '{dono,gerente,garcom,cozinha}') then raise exception 'sem permissão' using errcode = '42501'; end if;
  return query
  with pegas as (
    update public.vendas v set impressa_em = now()
    where v.id in (
      select x.id from public.vendas x
      where x.tenant_id = p_tenant and x.imprimir_cozinha and x.impressa_em is null and x.cancelada_em is null
        and x.criado_em > now() - interval '3 hours'
      order by x.criado_em limit 10
      for update skip locked
    )
    returning v.id, v.criado_em
  )
  select p.id, p.criado_em, f.codigo, f.nome from pegas p join public.fichas f on f.venda_id = p.id order by p.criado_em, f.criado_em, f.codigo;
end $$;

-- Caixa marca a venda para a cozinha imprimir (ou reimprimir)
create or replace function public.mandar_fichas_para_cozinha(p_venda uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_tenant uuid;
begin
  select tenant_id into v_tenant from public.vendas where id = p_venda and cancelada_em is null;
  if v_tenant is null then raise exception 'venda_nao_encontrada' using errcode = 'P0002'; end if;
  if not app.has_role(v_tenant, '{dono,gerente,garcom}') then raise exception 'sem permissão' using errcode = '42501'; end if;
  update public.vendas set imprimir_cozinha = true, impressa_em = null where id = p_venda;
end $$;

-- De quem é a cobrança da mesa (só enquanto pendente e por quem atende)
create or replace function public.definir_cliente_cobranca(p_id uuid, p_cliente text)
returns void language plpgsql security definer set search_path = public as $$
declare v_tenant uuid;
begin
  select tenant_id into v_tenant from public.cobrancas where id = p_id and status = 'pendente' and origem = 'mesa';
  if v_tenant is null then raise exception 'cobranca_invalida' using errcode = '23514'; end if;
  if not app.has_role(v_tenant, '{dono,gerente,garcom}') then raise exception 'sem permissão' using errcode = '42501'; end if;
  update public.cobrancas set cliente = nullif(left(trim(p_cliente), 30), '') where id = p_id;
end $$;

revoke all on function public.pegar_fichas_para_imprimir(uuid), public.mandar_fichas_para_cozinha(uuid), public.definir_cliente_cobranca(uuid, text) from public, anon;
grant execute on function public.pegar_fichas_para_imprimir(uuid), public.mandar_fichas_para_cozinha(uuid), public.definir_cliente_cobranca(uuid, text) to authenticated, service_role;

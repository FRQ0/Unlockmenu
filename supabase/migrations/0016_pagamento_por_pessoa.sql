-- Queiroz Gestão · Espetaria do Fabinho (1/1/2027)
-- Pagamento por pessoa nunca passa do que a pessoa deve nesta conta.
-- Antes o servidor só olhava o total da mesa. Na Mesa 01 (balcão, aberta dias) a mesa sempre deve,
-- então dava para lançar de novo o pagamento de quem já tinha pago (ex.: Pix e dinheiro da mesma pessoa).
-- Só troca a função registrar_pagamento_mesa; nada de tabela muda. Desfazer: supabase/desfazer/0016_desfazer.sql
begin;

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

  -- por pessoa: quem já pagou tudo o que pediu não paga de novo (tela velha, dois celulares, toque em outra forma).
  -- Na mesa que fica aberta dias (balcão) o total da mesa quase sempre deve, então só a conta da mesa não segura isso.
  -- Vale para o nome que tem item nesta conta; pagamento sem nome segue só a regra da mesa.
  if exists (
    select 1
    from (
      select trim(x.cliente) as nome, sum(round(x.valor, 2)) as valor
      from jsonb_to_recordset(p_pagamentos) as x(valor numeric, cliente text)
      where nullif(trim(x.cliente), '') is not null
      group by trim(x.cliente)
    ) n
    cross join lateral (
      select coalesce(sum(i.preco * i.quantidade), 0) as devido
      from public.orders o join public.order_items i on i.order_id = o.id
      where o.session_id = v_sessao and o.status <> 'cancelado' and trim(i.cliente) = left(n.nome, 30)
    ) d
    cross join lateral (
      select coalesce(sum(p.valor), 0) as pago
      from public.pagamentos p
      where p.session_id = v_sessao and p.status = 'confirmado' and trim(p.cliente) = left(n.nome, 30)
    ) g
    where d.devido > 0 and g.pago + n.valor > d.devido + 0.009
  ) then
    raise exception 'pessoa_ja_pagou' using errcode = '23514';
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

commit;

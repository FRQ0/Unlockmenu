-- Desfaz a 0016: volta registrar_pagamento_mesa como na 0015 (só confere o total da mesa).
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

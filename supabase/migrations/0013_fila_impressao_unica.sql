-- Uma fila só para a impressora: pedidos da mesa, fichas do caixa e notinhas de conta.
-- Cada coisa é pega por um aparelho só (nunca sai em dobro), e a janela que está em uso
-- tem prioridade: as outras só pegam o que ficou esperando mais que p_atraso segundos.
alter table public.orders add column if not exists impresso_em timestamptz;
update public.orders set impresso_em = coalesce(impresso_em, now()) where impresso_em is null; -- o que já existe não sai de novo
create index if not exists orders_fila_impressao on public.orders (tenant_id, criado_em) where impresso_em is null;

create or replace function public.pegar_para_imprimir(p_tenant uuid, p_atraso int default 0)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_limite timestamptz := now() - make_interval(secs => greatest(0, least(coalesce(p_atraso, 0), 120)));
  v_pedidos jsonb; v_fichas jsonb; v_notas jsonb;
begin
  if not app.has_role(p_tenant, '{dono,gerente,garcom,cozinha}') then raise exception 'sem permissão' using errcode = '42501'; end if;

  with pegos as (
    update public.orders o set impresso_em = now()
    where o.id in (
      select x.id from public.orders x
      where x.tenant_id = p_tenant and x.impresso_em is null and x.status = 'novo'
        and x.criado_em > now() - interval '3 hours' and x.criado_em <= v_limite
      order by x.criado_em limit 20
      for update skip locked
    )
    returning o.id, o.criado_em
  )
  select coalesce(jsonb_agg(id order by criado_em), '[]') into v_pedidos from pegos;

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

  return jsonb_build_object('pedidos', v_pedidos, 'vendas', v_fichas, 'notas', v_notas);
end $$;
revoke all on function public.pegar_para_imprimir(uuid, int) from public, anon;
grant execute on function public.pegar_para_imprimir(uuid, int) to authenticated, service_role;

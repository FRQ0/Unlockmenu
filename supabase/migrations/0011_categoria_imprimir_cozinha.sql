-- Bebidas que o balcão pega direto não precisam sair na impressora da cozinha.
-- Cada categoria escolhe se imprime (padrão: imprime).
alter table public.categories add column if not exists imprimir_cozinha boolean not null default true;

-- A fila de fichas passa a dizer o produto de cada ficha (para a cozinha filtrar pela categoria).
drop function if exists public.pegar_fichas_para_imprimir(uuid);
create function public.pegar_fichas_para_imprimir(p_tenant uuid)
returns table (venda_id uuid, criado_em timestamptz, codigo text, nome text, product_id uuid)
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
  select p.id, p.criado_em, f.codigo, f.nome, f.product_id from pegas p join public.fichas f on f.venda_id = p.id order by p.criado_em, f.criado_em, f.codigo;
end $$;
revoke all on function public.pegar_fichas_para_imprimir(uuid) from public, anon;
grant execute on function public.pegar_fichas_para_imprimir(uuid) to authenticated, service_role;

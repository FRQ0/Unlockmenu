-- Notinha da conta: qualquer aparelho da equipe pede, a janela da Cozinha imprime na térmica.
-- O conteúdo é montado no servidor a partir da conta da mesa (não vem pronto do celular).
create table if not exists public.impressoes (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  conteudo jsonb not null check (octet_length(conteudo::text) < 30000),
  criado_por uuid default auth.uid(),
  criado_em timestamptz not null default now(),
  impressa_em timestamptz
);
create index if not exists impressoes_fila on public.impressoes (tenant_id, criado_em) where impressa_em is null;
alter table public.impressoes enable row level security;
-- sem políticas: só pelas funções abaixo

create or replace function public.mandar_imprimir(p_tenant uuid, p_conteudo jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if not app.has_role(p_tenant, '{dono,gerente,garcom}') then raise exception 'sem permissão' using errcode = '42501'; end if;
  insert into public.impressoes (tenant_id, conteudo) values (p_tenant, p_conteudo) returning id into v_id;
  return v_id;
end $$;

-- A Cozinha pega o que espera impressão (cada notinha sai em um aparelho só)
create or replace function public.pegar_impressoes(p_tenant uuid)
returns table (id uuid, criado_em timestamptz, conteudo jsonb)
language plpgsql security definer set search_path = public as $$
begin
  if not app.has_role(p_tenant, '{dono,gerente,garcom,cozinha}') then raise exception 'sem permissão' using errcode = '42501'; end if;
  return query
  update public.impressoes i set impressa_em = now()
  where i.id in (
    select x.id from public.impressoes x
    where x.tenant_id = p_tenant and x.impressa_em is null and x.criado_em > now() - interval '30 minutes'
    order by x.criado_em limit 10
    for update skip locked
  )
  returning i.id, i.criado_em, i.conteudo;
end $$;

revoke all on function public.mandar_imprimir(uuid, jsonb), public.pegar_impressoes(uuid) from public, anon;
grant execute on function public.mandar_imprimir(uuid, jsonb), public.pegar_impressoes(uuid) to authenticated, service_role;

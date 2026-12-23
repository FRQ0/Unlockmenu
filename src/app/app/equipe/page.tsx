import type { Metadata } from "next";
import { staffPage } from "@/lib/staff";
import { tenantHas } from "@/lib/plans";
import { AdminEquipe } from "@/components/painel/AdminEquipe";
import type { Membership } from "@/lib/types";
import { adminClient } from "@/lib/supabase/admin";

export const metadata: Metadata = { title: "Equipe" };

export default async function EquipePage() {
  const { supabase, tenant, user } = await staffPage(["dono"]);
  const [{ data }, { data: mesas }] = await Promise.all([
    supabase.from("memberships").select("id,tenant_id,user_id,papel,nome,setores,ativo").eq("tenant_id", tenant.id).order("created_at"),
    supabase.from("tables").select("area").eq("tenant_id", tenant.id).not("area", "is", null),
  ]);
  // só diz se a pessoa tem PIN; o hash do PIN nunca sai do servidor
  const { data: pins } = await adminClient().from("memberships").select("id,pin_hash").eq("tenant_id", tenant.id);
  const comPin = new Set((pins ?? []).filter((p) => p.pin_hash).map((p) => p.id as string));
  const lista = ((data ?? []) as Membership[]).map((m) => ({ ...m, tem_pin: comPin.has(m.id) }));
  const areas = Array.from(new Set((mesas ?? []).map((m) => m.area as string).filter(Boolean))).sort();
  return (
    <AdminEquipe
      iniciais={lista}
      eu={user.id}
      slug={tenant.slug}
      setores={tenantHas(tenant, "painel_garcom_setores")}
      areas={areas}
      temCozinha={tenantHas(tenant, "pedidos")}
    />
  );
}

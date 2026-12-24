import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { staffPage } from "@/lib/staff";
import { tenantHas } from "@/lib/plans";
import { pedidosAtivos } from "@/lib/pedidos";
import { PainelCozinha } from "@/components/painel/PainelCozinha";

export const metadata: Metadata = { title: "Cozinha" };

export default async function CozinhaPage() {
  const { supabase, tenant } = await staffPage();
  if (!tenantHas(tenant, "pedidos")) redirect("/app/garcom");
  const [inicial, { data: areas }] = await Promise.all([pedidosAtivos(supabase, tenant.id), supabase.rpc("areas_cozinha", { p_tenant: tenant.id })]);
  return <PainelCozinha tenantId={tenant.id} nomeEstabelecimento={tenant.nome} inicial={inicial} comFichas={tenantHas(tenant, "fichas")} areas={(areas as string[] | null) ?? []} />;
}

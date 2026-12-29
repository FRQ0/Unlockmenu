// Salão e cozinha perguntam: a impressora está ligada? Tem pedido que não saiu no papel?
import { json } from "@/lib/http";
import { staffRoute } from "@/lib/route";
import { tenantHas } from "@/lib/plans";
import { statusImpressora } from "@/lib/impressao";

export const GET = staffRoute(["dono", "gerente", "garcom", "cozinha"], async ({ supabase, tenant }) => {
  if (!tenantHas(tenant, "pedidos")) return json({ usa: false });
  return json(await statusImpressora(supabase, tenant.id));
});

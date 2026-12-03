// Caixa: manda (ou manda de novo) as fichas da venda para a impressora da cozinha, e confere se já saíram.
import { fromDbError, HttpError, json } from "@/lib/http";
import { staffRoute } from "@/lib/route";
import { uuid } from "@/lib/schemas";
import { PODE_ATENDER } from "@/lib/staff";
import { requireFeature } from "@/lib/plans";

export const POST = staffRoute<{ id: string }>(PODE_ATENDER, async ({ supabase, tenant }, _req, { id }) => {
  requireFeature(tenant, "fichas");
  const { error } = await supabase.rpc("mandar_fichas_para_cozinha", { p_venda: uuid.parse(id) });
  if (error) throw fromDbError(error);
  return json({ ok: true });
});

export const GET = staffRoute<{ id: string }>(PODE_ATENDER, async ({ supabase, tenant }, _req, { id }) => {
  const { data } = await supabase.from("vendas").select("impressa_em").eq("tenant_id", tenant.id).eq("id", uuid.parse(id)).maybeSingle();
  if (!data) throw new HttpError(404, "Venda não encontrada.");
  return json({ impressa: !!data.impressa_em });
});

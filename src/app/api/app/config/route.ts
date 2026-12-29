// Identidade e configurações do estabelecimento.
import { fromDbError, HttpError, json, readJson } from "@/lib/http";
import { adminClient } from "@/lib/supabase/admin";
import { staffRoute } from "@/lib/route";
import { configTenant } from "@/lib/schemas";
import { PODE_GERIR } from "@/lib/staff";
import { requireFeature } from "@/lib/plans";
import { TENANT_COLS } from "@/lib/types";

export const PATCH = staffRoute(PODE_GERIR, async ({ supabase, tenant, membership, user }, req) => {
  const body = configTenant.parse(await readJson(req));
  requireFeature(tenant, "logo");
  const mudou = <K extends keyof typeof body>(k: K) => body[k] !== undefined && body[k] !== (tenant as Record<string, unknown>)[k];
  if (mudou("cor_primaria") || mudou("cor_secundaria") || mudou("capa_url")) requireFeature(tenant, "cores");
  if (mudou("google_review_url") && body.google_review_url) requireFeature(tenant, "avaliacao_google");
  if (mudou("modo_atendimento") && body.modo_atendimento === "chamar_pedir") requireFeature(tenant, "pedidos");
  if (mudou("alerta_minutos")) requireFeature(tenant, "alerta_gerente");
  const mexeNoRecebimento = mudou("pix_chave") || mudou("pix_nome") || mudou("pix_cidade") || mudou("infinitepay_handle");
  if (mexeNoRecebimento) {
    requireFeature(tenant, "pagamentos");
    // para onde vai o dinheiro: só o dono troca, e fica registrado
    if (membership.papel !== "dono") throw new HttpError(403, "Só o dono troca a chave Pix e a conta da InfinitePay.");
  }

  const { data, error } = await supabase.from("tenants").update(body).eq("id", tenant.id).select(TENANT_COLS).single();
  if (error) throw fromDbError(error);
  if (mexeNoRecebimento) {
    await adminClient().from("audit_log").insert({
      actor: user.id, tenant_id: tenant.id, acao: "recebimento_trocado",
      detalhes: { antes: { pix_chave: tenant.pix_chave, infinitepay_handle: tenant.infinitepay_handle }, depois: { pix_chave: data.pix_chave, infinitepay_handle: data.infinitepay_handle } },
    });
  }
  return json(data);
});

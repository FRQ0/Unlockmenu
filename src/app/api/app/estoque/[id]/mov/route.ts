// Chegou mercadoria, perda ou contagem (diz quanto tem de verdade; o banco grava a diferença).
import { fromDbError, json, readJson } from "@/lib/http";
import { staffRoute } from "@/lib/route";
import { estoqueMov, uuid } from "@/lib/schemas";
import { PODE_GERIR } from "@/lib/staff";

export const POST = staffRoute<{ id: string }>(PODE_GERIR, async ({ supabase, tenant }, req, { id }) => {
  const b = estoqueMov.parse(await readJson(req));
  const { data, error } = await supabase.rpc("estoque_movimentar", { p_tenant: tenant.id, p_item: uuid.parse(id), p_tipo: b.tipo, p_qtd: b.qtd, p_obs: b.obs ?? null });
  if (error) throw fromDbError(error);
  return json({ saldo: Number(data) });
});

import { fromDbError, json } from "@/lib/http";
import { staffRoute } from "@/lib/route";
import { uuid } from "@/lib/schemas";
import { PODE_GERIR } from "@/lib/staff";

export const DELETE = staffRoute<{ id: string }>(PODE_GERIR, async ({ supabase, tenant }, _req, { id }) => {
  const { error } = await supabase.rpc("estoque_apagar", { p_tenant: tenant.id, p_item: uuid.parse(id) });
  if (error) throw fromDbError(error);
  return json({ ok: true });
});

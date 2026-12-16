// A janela da Cozinha pega as notinhas de conta que esperam impressão (cada uma sai uma vez só).
import { fromDbError, json } from "@/lib/http";
import { staffRoute } from "@/lib/route";

export const POST = staffRoute(["dono", "gerente", "garcom", "cozinha"], async ({ supabase, tenant }) => {
  const { data, error } = await supabase.rpc("pegar_impressoes", { p_tenant: tenant.id });
  if (error) throw fromDbError(error);
  return json({ impressoes: (data ?? []) as { id: string; criado_em: string; conteudo: unknown }[] });
});

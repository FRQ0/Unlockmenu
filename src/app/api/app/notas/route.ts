// Nota fiscal (NFC-e): o dono guarda os dados que o contador passar. A emissão continua desligada
// até ligar a emissora e testar; o CSC nunca volta para a tela depois de guardado.
import { fromDbError, json, readJson } from "@/lib/http";
import { staffRoute } from "@/lib/route";
import { nfceConfig } from "@/lib/schemas";

export const PUT = staffRoute(["dono"], async ({ supabase, tenant }, req) => {
  const b = nfceConfig.parse(await readJson(req));
  const { csc, ...resto } = b;
  const linha = { tenant_id: tenant.id, ...resto, ...(csc ? { csc } : {}), atualizado_em: new Date().toISOString() };
  const { error } = await supabase.from("nfce_config").upsert(linha, { onConflict: "tenant_id" });
  if (error) throw fromDbError(error);
  return json({ ok: true });
});

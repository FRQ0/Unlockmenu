// A janela que imprime pega o que está na fila. ?atraso=8 quando a janela não está em uso:
// assim a janela que a pessoa está usando tem prioridade.
// ?area=Espetos: esta tela imprime só essa área da cozinha; &extras=1 se também imprime fichas e contas.
import { json } from "@/lib/http";
import { staffRoute } from "@/lib/route";
import { tenantHas } from "@/lib/plans";
import { pegarParaImprimir } from "@/lib/impressao";

export const POST = staffRoute(["dono", "gerente", "garcom", "cozinha"], async ({ supabase, tenant }, req) => {
  if (!tenantHas(tenant, "pedidos")) return json({ pedidos: [], vendas: [], notas: [] });
  const q = new URL(req.url).searchParams;
  const atraso = Math.max(0, Math.min(120, Number(q.get("atraso")) || 0));
  const area = q.get("area")?.trim().slice(0, 20) || null;
  return json(await pegarParaImprimir(supabase, tenant.id, atraso, area, q.get("extras") === "1", q.get("confirmar") === "1"));
});

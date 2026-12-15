// Tela da Cozinha (com impressão automática) pega as fichas vendidas no caixa para imprimir.
// O banco entrega cada venda a um aparelho só: nunca imprime em dobro.
import { fromDbError, json } from "@/lib/http";
import { staffRoute } from "@/lib/route";
import { tenantHas } from "@/lib/plans";
import { produtosSemCozinha } from "@/lib/pedidos";

export const POST = staffRoute(["dono", "gerente", "garcom", "cozinha"], async ({ supabase, tenant }) => {
  if (!tenantHas(tenant, "fichas")) return json({ vendas: [] });
  const [{ data, error }, semCozinha] = await Promise.all([
    supabase.rpc("pegar_fichas_para_imprimir", { p_tenant: tenant.id }),
    produtosSemCozinha(supabase, tenant.id),
  ]);
  if (error) throw fromDbError(error);
  const vendas = new Map<string, { id: string; criado_em: string; fichas: { codigo: string; nome: string; cozinha: boolean }[] }>();
  for (const l of (data ?? []) as { venda_id: string; criado_em: string; codigo: string; nome: string; product_id: string | null }[]) {
    const v = vendas.get(l.venda_id) ?? { id: l.venda_id, criado_em: l.criado_em, fichas: [] };
    v.fichas.push({ codigo: l.codigo, nome: l.nome, cozinha: !(l.product_id && semCozinha.has(l.product_id)) });
    vendas.set(l.venda_id, v);
  }
  return json({ vendas: [...vendas.values()] });
});

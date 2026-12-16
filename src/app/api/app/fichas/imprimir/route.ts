// Tela da Cozinha (com impressão automática) pega as fichas vendidas no caixa para imprimir.
// O banco entrega cada venda a um aparelho só: nunca imprime em dobro.
import { fromDbError, json } from "@/lib/http";
import { staffRoute } from "@/lib/route";
import { tenantHas } from "@/lib/plans";
import { donosDaCasa, produtosSemCozinha } from "@/lib/pedidos";

export const POST = staffRoute(["dono", "gerente", "garcom", "cozinha"], async ({ supabase, tenant }) => {
  if (!tenantHas(tenant, "fichas")) return json({ vendas: [] });
  const [{ data, error }, semCozinha, donos] = await Promise.all([
    supabase.rpc("pegar_fichas_para_imprimir", { p_tenant: tenant.id }),
    produtosSemCozinha(supabase, tenant.id),
    donosDaCasa(supabase, tenant.id),
  ]);
  if (error) throw fromDbError(error);
  // venda feita pelo dono imprime todas as fichas (até bebida)
  const ids = [...new Set(((data ?? []) as { venda_id: string }[]).map((l) => l.venda_id))];
  const { data: quem } = ids.length ? await supabase.from("vendas").select("id,criado_por").in("id", ids) : { data: [] };
  const doDono = new Set((quem ?? []).filter((v) => v.criado_por && donos.has(v.criado_por as string)).map((v) => v.id as string));
  const vendas = new Map<string, { id: string; criado_em: string; fichas: { codigo: string; nome: string; cozinha: boolean }[] }>();
  for (const l of (data ?? []) as { venda_id: string; criado_em: string; codigo: string; nome: string; product_id: string | null }[]) {
    const v = vendas.get(l.venda_id) ?? { id: l.venda_id, criado_em: l.criado_em, fichas: [] };
    v.fichas.push({ codigo: l.codigo, nome: l.nome, cozinha: doDono.has(l.venda_id) || !(l.product_id && semCozinha.has(l.product_id)) });
    vendas.set(l.venda_id, v);
  }
  return json({ vendas: [...vendas.values()] });
});

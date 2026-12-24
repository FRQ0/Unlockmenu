import "server-only";
// Fila da impressora térmica: pedidos das mesas, fichas do caixa e notinhas de conta.
// O banco entrega cada coisa a um aparelho só; aqui só monta o que vai no papel.
import type { SupabaseClient } from "@supabase/supabase-js";
import { fromDbError } from "./http";
import { donosDaCasa, pedidosPorIds, produtosSemCozinha, type Pedido } from "./pedidos";

type VendaFila = { venda_id: string; criado_em: string; criado_por: string | null; fichas: { codigo: string; nome: string; product_id: string | null }[] };

/**
 * area: esta tela imprime só uma área da cozinha (ex.: Espetos). Sem área, imprime tudo (como antes).
 * extras: com área, se esta tela também imprime as fichas do caixa e as notinhas de conta.
 */
export async function pegarParaImprimir(supabase: SupabaseClient, tenantId: string, atrasoSeg: number, area?: string | null, extras = true) {
  const { data, error } = area
    ? await supabase.rpc("pegar_area_para_imprimir", { p_tenant: tenantId, p_area: area, p_atraso: atrasoSeg, p_extras: extras })
    : await supabase.rpc("pegar_para_imprimir", { p_tenant: tenantId, p_atraso: atrasoSeg });
  if (error) throw fromDbError(error);
  const fila = (data ?? { pedidos: [], vendas: [], notas: [] }) as { pedidos: string[]; vendas: VendaFila[]; notas: unknown[] };

  // pedidos: só o que a cozinha faz (bebida de garçom fica de fora; o do dono sai tudo)
  const pedidos: (Pedido & { area?: string })[] = (await pedidosPorIds(supabase, tenantId, fila.pedidos))
    .map((p) => ({ ...p, area: area ?? undefined, itens: p.itens.filter((i) => i.cozinha !== false && (!area || i.area === area)) }))
    .filter((p) => p.itens.length);

  // fichas: mesma regra (venda feita pelo dono imprime todas)
  let vendas: { criado_em: string; fichas: { codigo: string; nome: string }[] }[] = [];
  if (fila.vendas.length) {
    const [semCozinha, donos] = await Promise.all([produtosSemCozinha(supabase, tenantId), donosDaCasa(supabase, tenantId)]);
    vendas = fila.vendas
      .map((v) => {
        const doDono = !!(v.criado_por && donos.has(v.criado_por));
        return { criado_em: v.criado_em, fichas: v.fichas.filter((f) => doDono || !(f.product_id && semCozinha.has(f.product_id))).map(({ codigo, nome }) => ({ codigo, nome })) };
      })
      .filter((v) => v.fichas.length);
  }
  return { pedidos, vendas, notas: fila.notas };
}

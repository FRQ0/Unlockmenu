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
export async function pegarParaImprimir(supabase: SupabaseClient, tenantId: string, atrasoSeg: number, area?: string | null, extras = true, confirmar = false) {
  const antigo = () =>
    area
      ? supabase.rpc("pegar_area_para_imprimir", { p_tenant: tenantId, p_area: area, p_atraso: atrasoSeg, p_extras: extras })
      : supabase.rpc("pegar_para_imprimir", { p_tenant: tenantId, p_atraso: atrasoSeg });
  // confirmar: o pedido só sai da fila de vez quando o computador avisa que imprimiu (senão volta em 1 minuto)
  let confirmando = confirmar;
  let { data, error } = confirmar
    ? await supabase.rpc("pegar_para_imprimir_confirmando", { p_tenant: tenantId, p_area: area ?? null, p_atraso: atrasoSeg, p_extras: extras })
    : await antigo();
  if (error && confirmar && semFuncao(error)) {
    // banco ainda sem a confirmação: imprime como antes
    confirmando = false;
    ({ data, error } = await antigo());
  }
  if (error) throw fromDbError(error);
  const fila = (data ?? { pedidos: [], vendas: [], notas: [] }) as { pedidos: string[]; vendas: VendaFila[]; notas: unknown[] };

  // pedidos: só o que a cozinha faz (bebida de garçom fica de fora; o do dono sai tudo)
  const todos: (Pedido & { area?: string })[] = (await pedidosPorIds(supabase, tenantId, fila.pedidos))
    .map((p) => ({ ...p, area: area ?? undefined, itens: p.itens.filter((i) => i.cozinha !== false && (!area || i.area === area)) }));
  const pedidos = todos.filter((p) => p.itens.length);
  // pedido só de bebida (não sai papel): já conta como impresso, para não voltar para a fila
  const semPapel = todos.filter((p) => !p.itens.length).map((p) => p.id);
  if (confirmando && semPapel.length) await confirmarImpressao(supabase, tenantId, semPapel, area);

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
  return { pedidos, vendas, notas: fila.notas, confirmar: confirmando };
}

function semFuncao(e: { code?: string } | null | undefined) {
  return e?.code === "PGRST202" || e?.code === "42883";
}

/** O computador da cozinha avisa que imprimiu estes pedidos. */
export async function confirmarImpressao(supabase: SupabaseClient, tenantId: string, pedidos: string[], area?: string | null) {
  if (!pedidos.length) return 0;
  const { data, error } = await supabase.rpc("confirmar_impressao", { p_tenant: tenantId, p_pedidos: pedidos, p_area: area ?? null });
  if (error && !semFuncao(error)) throw fromDbError(error);
  return Number(data ?? 0);
}

export type StatusImpressora = { usa: boolean; visto_em?: string; pendentes?: number; recentes?: number; parada_seg?: number };

/** Para o salão: a impressora está viva? Tem pedido que não saiu? */
export async function statusImpressora(supabase: SupabaseClient, tenantId: string): Promise<StatusImpressora> {
  const { data, error } = await supabase.rpc("status_impressora", { p_tenant: tenantId });
  if (error) {
    if (semFuncao(error)) return { usa: false };
    throw fromDbError(error);
  }
  return (data ?? { usa: false }) as StatusImpressora;
}

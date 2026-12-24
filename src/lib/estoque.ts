import "server-only";
// Estoque: itens com saldo, mínimo para avisar e quais pratos gastam cada um.
// A baixa acontece no banco (gatilho) quando o pedido é lançado na mesa ou a ficha é vendida.
import type { SupabaseClient } from "@supabase/supabase-js";
import { fromDbError } from "./http";

export type ItemEstoque = {
  id: string; nome: string; unidade: string; saldo: number; minimo: number; contado_em: string | null;
  receita: { product_id: string; quantidade: number }[];
};
export type MovEstoque = { item_id: string; tipo: string; qtd: number; saldo: number; obs: string | null; criado_em: string };

const num = (v: unknown) => Number(v ?? 0);

export async function lerEstoque(supabase: SupabaseClient, tenantId: string): Promise<ItemEstoque[]> {
  const { data, error } = await supabase
    .from("estoque_mesas_itens").select("id,nome,unidade,saldo,minimo,contado_em,estoque_mesas_receitas(product_id,quantidade)")
    .eq("tenant_id", tenantId).order("nome");
  if (error) throw fromDbError(error);
  return (data ?? []).map((i) => ({
    id: i.id as string, nome: i.nome as string, unidade: i.unidade as string, saldo: num(i.saldo), minimo: num(i.minimo),
    contado_em: (i.contado_em as string | null) ?? null,
    receita: ((i.estoque_mesas_receitas ?? []) as { product_id: string; quantidade: unknown }[]).map((r) => ({ product_id: r.product_id, quantidade: num(r.quantidade) })),
  }));
}

/** O que está no mínimo ou abaixo (para o aviso no salão, na cozinha e no painel). */
export async function acabando(supabase: SupabaseClient, tenantId: string) {
  const { data } = await supabase.from("estoque_mesas_itens").select("nome,unidade,saldo,minimo").eq("tenant_id", tenantId).order("nome");
  return (data ?? [])
    .map((i) => ({ nome: i.nome as string, unidade: i.unidade as string, saldo: num(i.saldo), minimo: num(i.minimo) }))
    .filter((i) => i.saldo <= i.minimo);
}

export async function movimentosRecentes(supabase: SupabaseClient, tenantId: string): Promise<MovEstoque[]> {
  const desde = new Date(Date.now() - 31 * 86400_000).toISOString();
  const { data } = await supabase
    .from("estoque_mesas_movs").select("item_id,tipo,qtd,saldo,obs,criado_em")
    .eq("tenant_id", tenantId).gte("criado_em", desde).order("criado_em", { ascending: false }).limit(1500);
  return (data ?? []).map((m) => ({ item_id: m.item_id as string, tipo: m.tipo as string, qtd: num(m.qtd), saldo: num(m.saldo), obs: (m.obs as string | null) ?? null, criado_em: m.criado_em as string }));
}

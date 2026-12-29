import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

export type PedidoStatus = "novo" | "preparando" | "pronto" | "entregue" | "cancelado";
/** cozinha: false quando a categoria do produto não sai na impressora da cozinha (ex.: cerveja). */
export type PedidoItem = { id?: string; nome: string; quantidade: number; preco: number; observacao: string | null; cliente: string | null; cozinha?: boolean; area?: string };
export type Pedido = {
  id: string;
  table_id: string;
  mesa: string;
  status: PedidoStatus;
  total: number;
  observacao: string | null;
  criado_em: string;
  garcom: string | null;
  itens: PedidoItem[];
};

const COLS = "id,table_id,status,total,observacao,criado_em,criado_por,tables(nome),order_items(id,product_id,nome,quantidade,preco,observacao,cliente)";

type Linha = {
  id: string; table_id: string; status: PedidoStatus; total: number | string; observacao: string | null; criado_em: string; criado_por: string | null;
  tables: { nome: string } | null; order_items: { id: string; product_id: string | null; nome: string; quantidade: number; preco: number | string; observacao: string | null; cliente: string | null }[];
};

function montar(l: Linha, nomes: Map<string, string>, semCozinha?: Set<string>, donos?: Set<string>, areas?: Map<string, string>): Pedido {
  // pedido lançado pelo dono ou gerente imprime tudo (até cerveja); o dos garçons não imprime bebida
  // pedido do delivery de fora também imprime tudo: a bebida vai junto na sacola
  const doDono = !!(l.criado_por && donos?.has(l.criado_por)) || (l.observacao ?? "").startsWith("DELIVERY #");
  return {
    id: l.id,
    table_id: l.table_id,
    mesa: l.tables?.nome ?? "Mesa",
    status: l.status,
    total: Number(l.total),
    observacao: l.observacao,
    criado_em: l.criado_em,
    garcom: l.criado_por ? (nomes.get(l.criado_por)?.split(" ")[0] ?? null) : null,
    itens: (l.order_items ?? []).map((i) => ({ id: i.id, nome: i.nome, quantidade: i.quantidade, preco: Number(i.preco), observacao: i.observacao, cliente: i.cliente ?? null, ...(semCozinha ? { cozinha: doDono || !(i.product_id && semCozinha.has(i.product_id)) } : {}), ...(areas ? { area: (i.product_id && areas.get(i.product_id)) || AREA_PADRAO } : {}) })),
  };
}

/** Categoria de bebida pelo nome (cerveja, refrigerante, suco, água, copos...). */
const BEBIDA = /cervej|chopp|refri|bebida|suco|agua|energetic|drink|dose|copo|caipir|cacha|pinga|vodka|whisk|vinho/;
export const ehCategoriaDeBebida = (nome: string) => BEBIDA.test(nome.toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, ""));

/** Produtos que não imprimem na cozinha quando o garçom lança: categoria marcada "não imprimir" ou categoria de bebida. */
export async function produtosSemCozinha(supabase: SupabaseClient, tenantId: string): Promise<Set<string>> {
  const { data } = await supabase.from("products").select("id,categories!inner(nome,imprimir_cozinha,area_cozinha)").eq("tenant_id", tenantId);
  type Cat = { nome: string; imprimir_cozinha: boolean | null; area_cozinha: string | null };
  return new Set(
    ((data ?? []) as unknown as { id: string; categories: Cat | Cat[] }[])
      .filter((p) => {
        const c = Array.isArray(p.categories) ? p.categories[0] : p.categories;
        // categoria com área escolhida (ex.: Bebidas) imprime na sua área; o nome de bebida só vale quando não tem área
        return !!c && (c.imprimir_cozinha === false || (!c.area_cozinha?.trim() && ehCategoriaDeBebida(c.nome)));
      })
      .map((p) => p.id),
  );
}

/** Área da cozinha quando a categoria não diz nenhuma. */
export const AREA_PADRAO = "Cozinha";

/** Área da cozinha de cada produto (vem da categoria): cada tela da cozinha imprime só a sua. */
export async function areasDosProdutos(supabase: SupabaseClient, tenantId: string): Promise<Map<string, string>> {
  const { data } = await supabase.from("products").select("id,categories(area_cozinha)").eq("tenant_id", tenantId);
  return new Map(
    ((data ?? []) as unknown as { id: string; categories: { area_cozinha: string | null } | { area_cozinha: string | null }[] | null }[]).map((p) => {
      const c = Array.isArray(p.categories) ? p.categories[0] : p.categories;
      return [p.id, c?.area_cozinha?.trim() || AREA_PADRAO];
    }),
  );
}

async function nomesEquipe(supabase: SupabaseClient, tenantId: string) {
  const { data } = await supabase.from("memberships").select("user_id,nome").eq("tenant_id", tenantId);
  return new Map((data ?? []).map((m) => [m.user_id as string, m.nome as string]));
}

/** Dono e gerente: o que eles lançam imprime tudo na cozinha, inclusive bebida. O do garçom não imprime bebida. */
export async function donosDaCasa(supabase: SupabaseClient, tenantId: string): Promise<Set<string>> {
  const { data } = await supabase.from("memberships").select("user_id").eq("tenant_id", tenantId).in("papel", ["dono", "gerente"]);
  return new Set((data ?? []).map((m) => m.user_id as string));
}

/** Pedidos em andamento (cozinha e garçom). Lido com o cliente do usuário: o RLS isola o estabelecimento. */
export async function pedidosAtivos(supabase: SupabaseClient, tenantId: string): Promise<Pedido[]> {
  const desde = new Date(Date.now() - 12 * 3600_000).toISOString();
  const [{ data }, nomes, semCozinha, donos, areas] = await Promise.all([
    supabase.from("orders").select(COLS).eq("tenant_id", tenantId).in("status", ["novo", "preparando", "pronto"]).is("pago_em", null).gte("criado_em", desde).order("criado_em"),
    nomesEquipe(supabase, tenantId),
    produtosSemCozinha(supabase, tenantId),
    donosDaCasa(supabase, tenantId),
    areasDosProdutos(supabase, tenantId),
  ]);
  return ((data ?? []) as unknown as Linha[]).map((l) => montar(l, nomes, semCozinha, donos, areas));
}

/** Pedidos escolhidos (fila da impressora), com cada item marcado se sai ou não na cozinha. */
export async function pedidosPorIds(supabase: SupabaseClient, tenantId: string, ids: string[]): Promise<Pedido[]> {
  if (!ids.length) return [];
  const [{ data }, nomes, semCozinha, donos, areas] = await Promise.all([
    supabase.from("orders").select(COLS).eq("tenant_id", tenantId).in("id", ids).order("criado_em"),
    nomesEquipe(supabase, tenantId),
    produtosSemCozinha(supabase, tenantId),
    donosDaCasa(supabase, tenantId),
    areasDosProdutos(supabase, tenantId),
  ]);
  return ((data ?? []) as unknown as Linha[]).map((l) => montar(l, nomes, semCozinha, donos, areas));
}

/** Conta aberta da mesa: todos os pedidos da sessão atual. */
export async function contaDaMesa(supabase: SupabaseClient, tenantId: string, tableId: string) {
  const { data: sessao } = await supabase
    .from("sessions").select("id,iniciada_em").eq("tenant_id", tenantId).eq("table_id", tableId).is("encerrada_em", null)
    .order("iniciada_em", { ascending: false }).limit(1).maybeSingle();
  if (!sessao) return { pedidos: [] as Pedido[], total: 0, pagamentos: [] as { id: string; metodo: string; valor: number; recebido: number | null; cliente: string | null; criado_em: string; por: string | null }[], pago: 0, falta: 0 };
  const [{ data }, nomes] = await Promise.all([
    supabase.from("orders").select(COLS).eq("tenant_id", tenantId).eq("session_id", sessao.id).neq("status", "cancelado").order("criado_em"),
    nomesEquipe(supabase, tenantId),
  ]);
  const pedidos = ((data ?? []) as unknown as Linha[]).map((l) => montar(l, nomes));
  const { data: pags } = await supabase.from("pagamentos").select("id,metodo,valor,recebido,cliente,criado_em,criado_por").eq("session_id", sessao.id).eq("status", "confirmado").order("criado_em");
  // hora e quem lançou: dois pagamentos iguais ficam fáceis de conferir
  const pagamentos = (pags ?? []).map((p) => ({
    id: p.id as string, metodo: p.metodo as string, valor: Number(p.valor), recebido: p.recebido === null ? null : Number(p.recebido), cliente: (p.cliente as string | null) ?? null,
    criado_em: p.criado_em as string, por: p.criado_por ? (nomes.get(p.criado_por as string) ?? null) : null,
  }));
  const total = Math.round(pedidos.reduce((s, p) => s + p.total, 0) * 100) / 100;
  const pago = Math.round(pagamentos.reduce((s, p) => s + p.valor, 0) * 100) / 100;
  return { pedidos, total, pagamentos, pago, falta: Math.max(0, Math.round((total - pago) * 100) / 100) };
}

// Dono e gerente baixam uma planilha (CSV, abre no Excel) com as vendas ou os pagamentos do período.
// Serve de cópia de segurança feita à mão: o banco gratuito não guarda cópia automática.
import { HttpError } from "@/lib/http";
import { staffRoute } from "@/lib/route";
import { PODE_GERIR } from "@/lib/staff";
import { requireFeature } from "@/lib/plans";
import { todasLinhas } from "@/lib/todasLinhas";

const cel = (v: unknown) => {
  const s = v === null || v === undefined ? "" : String(v);
  // ; é o separador que o Excel em português usa; aspas protegem o texto
  return /[";\n\r]/.test(s) || /^[=+\-@]/.test(s) ? `"${s.replace(/"/g, '""').replace(/^([=+\-@])/, "'$1")}"` : s;
};
const num = (n: unknown) => Number(n ?? 0).toFixed(2).replace(".", ",");
const data = (s: string) => new Date(s).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" });

type Item = { nome: string; quantidade: number; preco: number; cliente: string | null; orders: { criado_em: string; status: string; criado_por: string | null; tables: { nome: string } | null } | null };
type Pag = { metodo: string; valor: number; recebido: number | null; cliente: string | null; status: string; criado_em: string; criado_por: string | null; venda_id: string | null; sessions: { tables: { nome: string } | null } | null };

export const GET = staffRoute(PODE_GERIR, async ({ supabase, tenant }, req) => {
  requireFeature(tenant, "pedidos");
  const q = new URL(req.url).searchParams;
  const dias = Math.max(1, Math.min(90, Number(q.get("dias")) || 30));
  const tipo = q.get("tipo") === "pagamentos" ? "pagamentos" : "vendas";
  const desde = new Date(Date.now() - dias * 86_400_000).toISOString();
  const { data: equipe } = await supabase.from("memberships").select("user_id,nome").eq("tenant_id", tenant.id);
  const quem = new Map((equipe ?? []).map((m) => [m.user_id as string, m.nome as string]));

  let linhas: string[];
  if (tipo === "vendas") {
    const itens = (await todasLinhas(() =>
      supabase.from("order_items").select("nome,quantidade,preco,cliente,orders!inner(criado_em,status,criado_por,tables(nome))")
        .eq("tenant_id", tenant.id).gte("orders.criado_em", desde).order("id"),
    )) as unknown as Item[];
    linhas = [
      ["Data", "Mesa", "Item", "Quantidade", "Preço", "Total", "Cliente", "Lançado por", "Situação"].join(";"),
      ...itens.map((i) => [
        data(i.orders?.criado_em ?? ""), i.orders?.tables?.nome ?? "", i.nome, i.quantidade, num(i.preco), num(Number(i.preco) * i.quantidade),
        i.cliente ?? "", i.orders?.criado_por ? (quem.get(i.orders.criado_por) ?? "") : "", i.orders?.status === "cancelado" ? "cancelado" : "ok",
      ].map(cel).join(";")),
    ];
  } else {
    requireFeature(tenant, "pagamentos");
    const pags = (await todasLinhas(() =>
      supabase.from("pagamentos").select("metodo,valor,recebido,cliente,status,criado_em,criado_por,venda_id,sessions(tables(nome))")
        .eq("tenant_id", tenant.id).gte("criado_em", desde).order("id"),
    )) as unknown as Pag[];
    linhas = [
      ["Data", "Onde", "Forma", "Valor", "Recebido em dinheiro", "Cliente", "Lançado por", "Situação"].join(";"),
      ...pags.map((p) => [
        data(p.criado_em), p.venda_id ? "Fichas" : (p.sessions?.tables?.nome ?? ""), p.metodo, num(p.valor), p.recebido ? num(p.recebido) : "",
        p.cliente ?? "", p.criado_por ? (quem.get(p.criado_por) ?? "") : "", p.status === "cancelado" ? "desfeito" : "ok",
      ].map(cel).join(";")),
    ];
  }
  if (linhas.length > 200_001) throw new HttpError(413, "Período grande demais. Escolha menos dias.");
  const nome = `${tipo}-${new Date().toISOString().slice(0, 10)}-${dias}dias.csv`;
  // \uFEFF: o Excel reconhece os acentos
  return new Response("\uFEFF" + linhas.join("\r\n"), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${nome}"`, "Cache-Control": "no-store" },
  });
});

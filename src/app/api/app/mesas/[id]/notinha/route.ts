// Pede a notinha da conta (da mesa toda ou de uma pessoa). Sai na impressora da Cozinha.
import { z } from "zod";
import { fromDbError, HttpError, json, readJson } from "@/lib/http";
import { staffRoute } from "@/lib/route";
import { uuid } from "@/lib/schemas";
import { PODE_ATENDER } from "@/lib/staff";
import { requireFeature } from "@/lib/plans";
import { contaDaMesa } from "@/lib/pedidos";
import { agruparItens } from "@/lib/agrupar";
import { contaEmAberto } from "@/lib/pessoasPagas";

const corpo = z.object({ cliente: z.string().trim().min(1).max(30).nullable().optional() }).strict();
const r2 = (n: number) => Math.round(n * 100) / 100;

export const POST = staffRoute<{ id: string }>(PODE_ATENDER, async ({ supabase, tenant }, req, { id }) => {
  requireFeature(tenant, "pedidos");
  const tableId = uuid.parse(id);
  const { cliente = null } = corpo.parse(await readJson(req));
  const [contaToda, { data: mesa }] = await Promise.all([
    contaDaMesa(supabase, tenant.id, tableId),
    supabase.from("tables").select("nome").eq("id", tableId).eq("tenant_id", tenant.id).maybeSingle(),
  ]);
  if (!mesa) throw new HttpError(404, "Mesa não encontrada.");
  // notinha de uma pessoa: só o que ela tem em aberto (o que já pagou antes, na mesma mesa, não volta)
  const conta = cliente ? contaEmAberto(contaToda) : contaToda;
  // mesmo nome do cartão da conta (exato), para a notinha bater com o que aparece na tela
  const eh = (n: string | null) => !!n && n.trim() === cliente;
  const itens = agruparItens(conta.pedidos.flatMap((p) => p.itens).filter((i) => (cliente ? eh(i.cliente) : true)))
    .map((i) => ({ nome: i.nome, quantidade: i.quantidade, valor: r2(i.preco * i.quantidade) }));
  if (!itens.length) throw new HttpError(400, "Nada para imprimir nesta conta.");
  const total = r2(itens.reduce((s, i) => s + i.valor, 0));
  const pago = r2(conta.pagamentos.filter((p) => (cliente ? eh(p.cliente) : true)).reduce((s, p) => s + p.valor, 0));
  const conteudo = {
    tipo: "conta",
    estabelecimento: tenant.nome,
    mesa: mesa.nome,
    cliente,
    itens,
    total,
    pago,
    falta: Math.max(0, r2(total - pago)),
    quando: new Date().toISOString(),
  };
  const { error } = await supabase.rpc("mandar_imprimir", { p_tenant: tenant.id, p_conteudo: conteudo });
  if (error) throw fromDbError(error);
  return json({ ok: true });
});

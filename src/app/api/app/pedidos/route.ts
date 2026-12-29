// Comanda do garçom: cria pedido (preço calculado no banco) e lista os pedidos em andamento.
import { after } from "next/server";
import { fromDbError, HttpError, json, readJson } from "@/lib/http";
import { tenantHas } from "@/lib/plans";
import { enviarPush } from "@/lib/push";
import { staffRoute } from "@/lib/route";
import { pedidoCriar } from "@/lib/schemas";
import { PODE_ATENDER } from "@/lib/staff";
import { requireFeature } from "@/lib/plans";
import { pedidosAtivos } from "@/lib/pedidos";
import { adminClient } from "@/lib/supabase/admin";
import { nomeComEspeto, obsEspeto, opcoesEspeto, pedeEspeto, precoComEspeto } from "@/lib/espeto";

export const GET = staffRoute(undefined, async ({ supabase, tenant }) => {
  requireFeature(tenant, "pedidos");
  return json({ pedidos: await pedidosAtivos(supabase, tenant.id) });
});

export const POST = staffRoute(PODE_ATENDER, async ({ supabase, tenant }, req) => {
  requireFeature(tenant, "pedidos");
  const b = pedidoCriar.parse(await readJson(req, 16 * 1024));

  // jantinha com espeto: confere o espetinho escolhido e já manda ele na observação (a cozinha vê de cara)
  type Ajuste = { product_id: string; observacao: string; nome: string; preco: number; obsFinal: string | null };
  const ajustes: Ajuste[] = [];
  let itens: Omit<(typeof b.itens)[number], "espeto_id">[] = b.itens.map(({ espeto_id: _e, ...i }) => i);
  if (b.itens.some((i) => i.espeto_id)) {
    const [{ data: prods }, { data: cats }] = await Promise.all([
      supabase.from("products").select("id,nome,preco,categoria_id,disponivel").eq("tenant_id", tenant.id),
      supabase.from("categories").select("id,nome").eq("tenant_id", tenant.id),
    ]);
    const produtos = (prods ?? []).map((p) => ({ id: p.id as string, nome: p.nome as string, preco: Number(p.preco), categoria_id: (p.categoria_id as string | null) ?? null, disponivel: p.disponivel as boolean }));
    const porId = new Map(produtos.map((p) => [p.id, p]));
    const opcoes = opcoesEspeto(produtos, (cats ?? []) as { id: string; nome: string }[]);
    itens = b.itens.map(({ espeto_id, ...i }) => {
      if (!espeto_id) return i;
      const prato = porId.get(i.product_id);
      const esp = opcoes.find((o) => o.id === espeto_id);
      if (!prato || !pedeEspeto(prato.nome) || !esp) throw new HttpError(400, "Espetinho inválido. Atualize a tela e escolha de novo.");
      const observacao = obsEspeto(esp.nome, i.observacao);
      ajustes.push({ product_id: prato.id, observacao, nome: nomeComEspeto(prato.nome, esp.nome), preco: precoComEspeto(prato.preco, esp, opcoes), obsFinal: i.observacao?.trim() || null });
      return { ...i, observacao };
    });
  }

  const args = { p_table: b.table_id, p_itens: itens, p_observacao: b.observacao ?? null };
  let { data, error } = await supabase.rpc("criar_pedido", b.chave ? { ...args, p_chave: b.chave } : args);
  // banco ainda sem a chave (antes da atualização): lança como antes
  if (error && b.chave && (error.code === "PGRST202" || error.code === "42883")) ({ data, error } = await supabase.rpc("criar_pedido", args));
  if (error) throw fromDbError(error);

  // grava o nome com o espetinho e o preço dele (o banco gravou o preço da jantinha)
  if (ajustes.length) {
    try {
      const db = adminClient();
      for (const a of ajustes) {
        const { error: e } = await db.from("order_items").update({ nome: a.nome, preco: a.preco, observacao: a.obsFinal })
          .eq("order_id", data).eq("tenant_id", tenant.id).eq("product_id", a.product_id).eq("observacao", a.observacao);
        if (e) throw e;
      }
      const { data: linhas } = await db.from("order_items").select("preco,quantidade").eq("order_id", data).eq("tenant_id", tenant.id);
      const total = Math.round((linhas ?? []).reduce((s, l) => s + Number(l.preco) * l.quantidade, 0) * 100) / 100;
      await db.from("orders").update({ total }).eq("id", data).eq("tenant_id", tenant.id);
    } catch (e) {
      // o pedido já foi; o espetinho segue na observação
      console.error("ajuste do espetinho", e);
    }
  }
  if (tenantHas(tenant, "push")) {
    after(() => enviarPush(tenant.id, { title: "Novo pedido na cozinha", body: `${b.itens.reduce((s, i) => s + i.quantidade, 0)} item(ns)`, url: "/app/cozinha", tag: `pedido-${data}` }, ["cozinha"]));
  }
  return json({ id: data }, 201);
});

// Corrigir pedido errado na conta da mesa (botão Corrigir): diminui a quantidade ou tira o item.
// Só com a mesa aberta e o pedido não pago; a conta não pode ficar menor que o que já foi pago.
// O item certo entra por "+ Pedido". Fica registrado quem corrigiu. O estoque volta sozinho (gatilho do banco).
import { z } from "zod";
import { HttpError, json, readJson } from "@/lib/http";
import { staffRoute } from "@/lib/route";
import { uuid } from "@/lib/schemas";
import { PODE_ATENDER } from "@/lib/staff";
import { requireFeature } from "@/lib/plans";
import { adminClient } from "@/lib/supabase/admin";

const corpo = z.object({ quantidade: z.number().int().min(1).max(50) }).strict();
const r2 = (n: number) => Math.round(n * 100) / 100;

async function corrigir(tenantId: string, userId: string, itemId: string, quantidade: number) {
  const db = adminClient();
  const { data: item } = await db
    .from("order_items").select("id,order_id,nome,preco,quantidade,orders!inner(id,tenant_id,status,pago_em,session_id)")
    .eq("id", itemId).eq("tenant_id", tenantId).maybeSingle();
  if (!item) throw new HttpError(404, "Item não encontrado.");
  const pedido = (Array.isArray(item.orders) ? item.orders[0] : item.orders) as { id: string; tenant_id: string; status: string; pago_em: string | null; session_id: string | null };
  if (!pedido || pedido.tenant_id !== tenantId || pedido.status === "cancelado") throw new HttpError(404, "Item não encontrado.");
  if (pedido.pago_em) throw new HttpError(400, "Esse pedido já foi pago.");
  if (!pedido.session_id) throw new HttpError(400, "Esse pedido não está numa mesa aberta.");
  const { data: sessao } = await db.from("sessions").select("id,encerrada_em").eq("id", pedido.session_id).maybeSingle();
  if (!sessao || sessao.encerrada_em) throw new HttpError(400, "A mesa já foi fechada.");
  if (quantidade > item.quantidade) throw new HttpError(400, "Para aumentar, lance em + Pedido.");
  if (quantidade === item.quantidade) return;

  // a conta não pode ficar menor que o que já foi pago
  const [{ data: pedidos }, { data: pags }] = await Promise.all([
    db.from("orders").select("total").eq("session_id", sessao.id).neq("status", "cancelado"),
    db.from("pagamentos").select("valor").eq("session_id", sessao.id).eq("status", "confirmado"),
  ]);
  const total = (pedidos ?? []).reduce((s, o) => s + Number(o.total), 0);
  const pago = (pags ?? []).reduce((s, p) => s + Number(p.valor), 0);
  const novoTotal = total - Number(item.preco) * (item.quantidade - quantidade);
  if (novoTotal + 0.009 < pago) throw new HttpError(400, "A conta ficaria menor que o que já foi pago.");

  const { error } = quantidade === 0
    ? await db.from("order_items").delete().eq("id", item.id)
    : await db.from("order_items").update({ quantidade }).eq("id", item.id);
  if (error) throw new HttpError(500, "Não deu para corrigir agora.");

  const { data: resto } = await db.from("order_items").select("preco,quantidade").eq("order_id", pedido.id);
  const totalPedido = r2((resto ?? []).reduce((s, i) => s + Number(i.preco) * i.quantidade, 0));
  await db.from("orders").update(resto?.length ? { total: totalPedido } : { total: 0, status: "cancelado" }).eq("id", pedido.id);
  await db.from("audit_log").insert({
    actor: userId, tenant_id: tenantId, acao: "corrigir_item",
    detalhes: { item: item.id, pedido: pedido.id, nome: item.nome, de: item.quantidade, para: quantidade },
  });
}

export const PATCH = staffRoute<{ id: string }>(PODE_ATENDER, async ({ tenant, user }, req, { id }) => {
  requireFeature(tenant, "pedidos");
  const { quantidade } = corpo.parse(await readJson(req, 1024));
  await corrigir(tenant.id, user.id, uuid.parse(id), quantidade);
  return json({ ok: true });
});

export const DELETE = staffRoute<{ id: string }>(PODE_ATENDER, async ({ tenant, user }, _req, { id }) => {
  requireFeature(tenant, "pedidos");
  await corrigir(tenant.id, user.id, uuid.parse(id), 0);
  return json({ ok: true });
});

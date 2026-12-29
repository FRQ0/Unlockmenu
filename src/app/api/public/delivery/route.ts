// Pedido do site de delivery do estabelecimento (sem login, outro domínio).
// Entra na mesa "Delivery" do salão: aparece na comanda, sai na impressora da cozinha
// e é recebido no caixa como qualquer mesa. Sem a mesa "Delivery" ativa, nada é gravado.
// Proteções: validação estrita, rate limit por IP e por estabelecimento, preço sempre do
// banco, pedido repetido (mesma ref) não entra duas vezes, resposta mínima.
import { after } from "next/server";
import { HttpError, json, readJson } from "@/lib/http";
import { ZodError } from "zod";
import { adminClient } from "@/lib/supabase/admin";
import { createHash } from "node:crypto";
import { clientIp, hashIp, requireRateLimit } from "@/lib/security";
import { tenantPublico } from "@/lib/public-data";
import { tenantHas, type TenantPlano } from "@/lib/plans";
import { enviarPush } from "@/lib/push";
import { criarLink } from "@/lib/infinitepay";
import { baseDoTenant } from "@/lib/urls";
import { acharMesaDelivery, ajustesDelivery, clienteNaConta, deliveryPedido, itemTaxa, montarItens, observacaoDelivery, totalItens } from "@/lib/delivery";

// O site do delivery fica em outro domínio e não usa cookie: libera a leitura da resposta.
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "content-type",
  "Access-Control-Max-Age": "86400",
};

function resp(data: unknown, status = 200) {
  const r = json(data, status);
  for (const [k, v] of Object.entries(CORS)) r.headers.set(k, v);
  return r;
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}

/** Pedido só vale vindo da própria página do delivery (o sistema ou o domínio da casa), não de outro site. */
async function origemPermitida(req: Request, slug: string): Promise<boolean> {
  const origem = req.headers.get("origin");
  if (!origem) return true; // sem Origin não é navegador mandando de outro site
  let host: string;
  try {
    host = new URL(origem).host.toLowerCase();
  } catch {
    return false;
  }
  const proprio = new URL(req.url).host.toLowerCase();
  const raiz = (process.env.NEXT_PUBLIC_ROOT_DOMAIN ?? "").toLowerCase();
  if (host === proprio || (raiz && (host === raiz || host.endsWith(`.${raiz}`)))) return true;
  const { data } = await adminClient().from("tenants").select("dominio_custom").eq("slug", slug).maybeSingle();
  const dom = (data?.dominio_custom as string | null)?.toLowerCase();
  return !!dom && (host === dom || host === `www.${dom}`);
}

/** Mesma ref do mesmo site = mesma chave: o banco não grava o pedido duas vezes nem se chegarem juntos. */
function chaveDaRef(slug: string, ref: string): string {
  const h = createHash("sha256").update(`delivery:${slug}:${ref}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

export async function POST(req: Request) {
  try {
    return await criar(req);
  } catch (e) {
    if (e instanceof HttpError) return resp({ error: e.message }, e.status);
    if (e instanceof ZodError) return resp({ error: "Dados inválidos." }, 400);
    console.error("[delivery]", e instanceof Error ? e.message : e);
    return resp({ error: "Erro interno. Tente novamente." }, 500);
  }
}

async function criar(req: Request) {
  const body = deliveryPedido.parse(await readJson(req, 16 * 1024));
  if (!(await origemPermitida(req, body.slug))) throw new HttpError(403, "Pedido de fora do site do delivery.");
  const ipHash = hashIp(await clientIp());
  const [, , tenant] = await Promise.all([
    requireRateLimit(`delivery:ip:${ipHash}`, 8, 600),
    requireRateLimit(`delivery:loja:${body.slug}`, 120, 3600),
    tenantPublico(body.slug),
  ]);
  if (!tenant || !tenant.ativo) throw new HttpError(404, "Estabelecimento indisponível.");
  const db = adminClient();
  const { data: cfg } = await db.from("tenants").select("plano,status,trial_ends_at,slug,dominio_custom,infinitepay_handle").eq("id", tenant.id).maybeSingle();
  const plano = cfg as (TenantPlano & { slug: string; dominio_custom: string | null; infinitepay_handle: string | null }) | null;
  if (!plano || !tenantHas(plano, "pedidos")) throw new HttpError(409, "O delivery não está ligado no sistema.");
  const { data: mesas } = await db.from("tables").select("id,nome").eq("tenant_id", tenant.id).eq("ativa", true);
  let mesa = acharMesaDelivery((mesas ?? []) as { id: string; nome: string }[]);
  if (!mesa && ajustesDelivery(tenant.slug).soSistema) {
    // estabelecimento que só recebe delivery pelo sistema: a mesa "Delivery" nasce no primeiro pedido
    const { data: nova } = await db.from("tables").insert({ tenant_id: tenant.id, nome: "Delivery", ordem: 999 }).select("id,nome").single();
    mesa = (nova as { id: string; nome: string } | null) ?? null;
  }
  if (!mesa) throw new HttpError(409, "O delivery não está ligado no sistema.");

  if (body.cliente.tipo === "entrega" && !body.cliente.endereco) throw new HttpError(400, "Falta o endereço.");

  const [{ data: prods }, { data: cats }] = await Promise.all([
    db.from("products").select("id,nome,preco,categoria_id,disponivel").eq("tenant_id", tenant.id),
    db.from("categories").select("id,nome").eq("tenant_id", tenant.id),
  ]);
  const { ok: itens, faltando } = montarItens(body.itens, (prods ?? []) as never, (cats ?? []) as never);
  if (faltando.length) return resp({ error: "Alguns itens acabaram agora. Atualize a página e tire da sacola", faltando: faltando.slice(0, 10) }, 400);
  const taxa = itemTaxa(ajustesDelivery(tenant.slug).taxa, body.cliente.tipo);
  if (taxa) itens.push(taxa); // taxa de entrega conta no caixa como os outros itens

  const online = body.pagarOnline === true && tenantHas(plano, "pagamentos") && !!plano.infinitepay_handle;
  if (online) body.cliente.pagamento = "Online pelo link (Pix ou cartão)";

  const observacao = observacaoDelivery(body.ref, body.cliente);

  // pedido repetido (toque duplo, cliente voltou e reenviou): não entra de novo
  const { data: igual } = await db
    .from("orders")
    .select("id,total")
    .eq("tenant_id", tenant.id)
    .eq("table_id", mesa.id)
    .like("observacao", `DELIVERY #${body.ref} %`)
    .gte("criado_em", new Date(Date.now() - 6 * 3600_000).toISOString())
    .limit(1)
    .maybeSingle();
  if (igual) return resp({ ok: true, repetido: true, total: Number(igual.total) });

  // mesa Delivery fica "ocupada" (abre a conta se não houver)
  const { data: aberta } = await db
    .from("sessions")
    .select("id")
    .eq("table_id", mesa.id)
    .is("encerrada_em", null)
    .order("iniciada_em", { ascending: false })
    .limit(1)
    .maybeSingle();
  let sessao = aberta?.id as string | undefined;
  if (sessao) {
    await db.from("sessions").update({ ultima_atividade: new Date().toISOString() }).eq("id", sessao);
  } else {
    const { data: nova, error } = await db.from("sessions").insert({ tenant_id: tenant.id, table_id: mesa.id }).select("id").single();
    if (error || !nova) throw new HttpError(500, "Erro interno. Tente novamente.");
    sessao = nova.id as string;
  }

  const total = totalItens(itens);
  const { data: pedido, error: ePed } = await db
    .from("orders")
    .insert({ tenant_id: tenant.id, table_id: mesa.id, session_id: sessao, observacao, total, chave: chaveDaRef(tenant.slug, body.ref) })
    .select("id")
    .single();
  // dois envios iguais chegaram juntos: o outro já gravou
  if (ePed?.code === "23505") return resp({ ok: true, repetido: true, total });
  if (ePed?.code === "PGRST204" || (ePed && /chave/.test(ePed.message ?? ""))) {
    // banco ainda sem a coluna chave: grava como antes
    const { data: p2, error: e2 } = await db.from("orders").insert({ tenant_id: tenant.id, table_id: mesa.id, session_id: sessao, observacao, total }).select("id").single();
    if (e2 || !p2) throw new HttpError(500, "Erro interno. Tente novamente.");
    return await depoisDoPedido(p2.id as string);
  }
  if (ePed || !pedido) throw new HttpError(500, "Erro interno. Tente novamente.");
  return await depoisDoPedido(pedido.id as string);

  async function depoisDoPedido(pedidoId: string) {
  const pedido = { id: pedidoId };

  const cliente = clienteNaConta(body.cliente.nome);
  const { error: eItens } = await db.from("order_items").insert(
    itens.map((i) => ({ tenant_id: tenant.id, order_id: pedido.id, product_id: i.product_id, nome: i.nome, preco: i.preco, quantidade: i.quantidade, observacao: i.observacao, cliente })),
  );
  if (eItens) {
    await db.from("orders").delete().eq("id", pedido.id).eq("tenant_id", tenant.id);
    throw new HttpError(500, "Erro interno. Tente novamente.");
  }

  after(async () => {
    if (tenantHas(plano, "push")) {
      await enviarPush(tenant.id, { title: `Novo delivery: ${cliente}`, body: "Toque para abrir o painel", url: "/app/garcom", tag: `delivery-${pedido.id}` }, ["dono", "gerente", "garcom"]);
    }
  });

  // pagamento online: cobrança da conta da mesa Delivery no valor deste pedido; quando a InfinitePay
  // confirma (webhook já existente), vira pagamento da conta e entra no caixa.
  let link_url: string | null = null;
  if (online) {
    try {
      const { data: cob, error: eCob } = await db
        .from("cobrancas")
        .insert({ tenant_id: tenant.id, origem: "mesa", session_id: sessao, tipo: "link", valor: total, parcelas: 1 })
        .select("id,token")
        .single();
      if (eCob || !cob) throw new Error(eCob?.message ?? "cobrança");
      const { base, prefixo } = baseDoTenant(plano);
      const site = (process.env.NEXT_PUBLIC_SITE_URL ?? new URL(req.url).origin).replace(/\/$/, "");
      const link = await criarLink({
        handle: plano.infinitepay_handle!,
        orderNsu: cob.id,
        centavos: Math.round(total * 100),
        descricao: `Delivery - ${tenant.nome}`,
        redirectUrl: `${base}${prefixo}/pago?delivery=1`,
        webhookUrl: `${site}/api/webhooks/infinitepay?c=${cob.id}&t=${cob.token}`,
      });
      await db.rpc("salvar_link_cobranca", { p_id: cob.id, p_url: link.url, p_slug: link.slug });
      link_url = link.url;
    } catch (e) {
      console.error("[delivery] link", e instanceof Error ? e.message : e);
    }
  }

  return resp({ ok: true, total, ...(online ? { link_url, pagamento_online: !!link_url } : {}) });
  }
}

// Delivery do estabelecimento: link próprio (ex.: /espetaria-do-fabinho/delivery) para pôr no
// Instagram e no Google. Cardápio, preços e fotos vêm do painel; o pedido vai pelo WhatsApp do
// estabelecimento e, se existir a mesa "Delivery", entra também na comanda, na cozinha e no caixa.
import type { Metadata } from "next";
import type { CSSProperties } from "react";
import Script from "next/script";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { cardapioPublico, tenantPublico } from "@/lib/public-data";
import { Indisponivel } from "@/components/cliente/TenantTema";
import { normalizar, pedeEspeto } from "@/lib/espeto";
import { acharMesaDelivery, ajustesDelivery, ehDomingo } from "@/lib/delivery";
import { adminClient } from "@/lib/supabase/admin";
import { tenantHas, type TenantPlano } from "@/lib/plans";

type P = { params: Promise<{ slug: string }> };



const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const logoDe = (t: { nome: string; logo_url: string | null }) => (/fabinho/i.test(t.nome) ? "/brand/fabinho-logo.webp" : t.logo_url);
const cor = (c: string | null | undefined) => (c && /^#[0-9a-fA-F]{6}$/.test(c) ? c : null);
// WhatsApp guardado sem o 55: completa para o link do wa.me
const whats = (n: string | null) => (!n ? "" : n.length <= 11 ? `55${n}` : n);

export async function generateMetadata({ params }: P): Promise<Metadata> {
  const t = await tenantPublico((await params).slug);
  if (!t) return { title: "Delivery" };
  const logo = logoDe(t);
  return {
    title: `Delivery · ${t.nome}`,
    description: ajustesDelivery(t.slug).soSistema ? `Peça no ${t.nome} pelo celular. O pedido vai direto para a nossa cozinha.` : `Peça no ${t.nome} pelo celular. O pedido chega pronto no WhatsApp.`,
    icons: logo ? { icon: logo } : undefined,
    openGraph: { title: `Delivery · ${t.nome}`, description: "Faça seu pedido pelo celular.", images: logo ? [logo] : [] },
  };
}

export default async function DeliveryPage({ params }: P) {
  const { slug } = await params;
  const tenant = await tenantPublico(slug);
  if (!tenant) notFound();
  if (!tenant.ativo) return <Indisponivel nome={tenant.nome} />;
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  const { categorias, produtos } = await cardapioPublico(tenant);

  const ajustes = ajustesDelivery(tenant.slug);
  // caixa ligado = existe a mesa "Delivery"; pagar online = InfiniteTag cadastrada e plano com pagamentos
  const db = adminClient();
  const [{ data: mesas }, { data: cfg }] = await Promise.all([
    db.from("tables").select("id,nome").eq("tenant_id", tenant.id).eq("ativa", true),
    db.from("tenants").select("plano,status,trial_ends_at,infinitepay_handle").eq("id", tenant.id).maybeSingle(),
  ]);
  const plano = cfg as (TenantPlano & { infinitepay_handle: string | null }) | null;
  const caixaLigado = !!plano && tenantHas(plano, "pedidos") && (!!ajustes.soSistema || !!acharMesaDelivery((mesas ?? []) as { nome: string }[]));
  const pagarOnline = caixaLigado && !!plano && tenantHas(plano, "pagamentos") && !!plano.infinitepay_handle;
  const catEspeto = categorias.find((c) => normalizar(c.nome) === "espetinhos")?.nome;
  const cardapio = categorias
    .map((c) => ({
      categoria: c.nome,
      itens: produtos
        .filter((p) => p.categoria_id === c.id && p.disponivel)
        .map((p) => ({
          nome: p.nome,
          preco: p.preco,
          ...(p.descricao ? { desc: p.descricao } : {}),
          ...(catEspeto && pedeEspeto(p.nome) ? { escolher: catEspeto } : {}),
          foto: p.foto_url ?? p.poster_url ?? "",
        })),
    }))
    .filter((c) => c.itens.length);

  const loja = {
    nome: tenant.nome,
    whatsapp: whats(tenant.whatsapp),
    instagram: tenant.instagram ?? "",
    entrega: true,
    retirada: true,
    taxaEntrega: ajustes.taxa ?? null,
    destaque: ajustes.domingo && ehDomingo() ? { nome: ajustes.domingo, selo: "Hoje é domingo" } : null,
    aviso: tenant.horarios ?? "",
    pagamentos: ["Pix", "Dinheiro", "Cartão na entrega"],
    sistemaDoBar: { ligado: true, endereco: "/api/public/delivery", slug: tenant.slug },
    caixaLigado,
    soSistema: !!ajustes.soSistema,
    pagarOnline,
  };
  const dados = JSON.stringify({ loja, cardapio }).replace(/</g, "\\u003c");
  const logo = logoDe(tenant);
  const corpo = CORPO.replace("__PRIVACIDADE__", `/${tenant.slug}/privacidade`).replace("__LOGO__", logo ? `<img src="${esc(logo)}" alt="" class="logo" width="88" height="88">` : "");
  const estilo = { ...(cor(tenant.cor_primaria) ? { "--verm": cor(tenant.cor_primaria) } : {}), ...(cor(tenant.cor_secundaria) ? { "--amar": cor(tenant.cor_secundaria) } : {}) } as CSSProperties;

  return (
    <>
      <link rel="stylesheet" href="/delivery-app/estilo.css" />
      <div style={estilo} className={ajustes.soSistema ? "facil" : undefined} dangerouslySetInnerHTML={{ __html: corpo }} />
      <script id="delivery-dados" type="application/json" nonce={nonce} dangerouslySetInnerHTML={{ __html: dados }} />
      <Script src="/delivery-app/app.js" strategy="afterInteractive" nonce={nonce} />
    </>
  );
}

const CORPO = `<header class="topo">
  __LOGO__
  <div>
    <h1 id="nome-loja"></h1>
    <p class="sub">Faça seu pedido aqui e ele chega pronto no nosso WhatsApp.</p>
    <p class="aviso" id="aviso" hidden></p>
  </div>
</header>

<nav class="cats scroll" id="cats" aria-label="Categorias"></nav>

<main id="lista"></main>

<footer class="rodape">
  <a id="insta" href="#"></a>
</footer>

<button class="sacola" id="abrir-sacola" hidden>
  <span id="sacola-qtd">0 itens</span>
  <strong>Ver pedido</strong>
  <span id="sacola-total">R$ 0,00</span>
</button>

<!-- escolher o espetinho da jantinha -->
<div class="fundo" id="escolha" hidden>
  <div class="folha" role="dialog" aria-modal="true" aria-labelledby="escolha-titulo">
    <h2 id="escolha-titulo">Qual espetinho?</h2>
    <div id="escolha-opcoes" class="opcoes"></div>
    <button class="btn-sec" data-fechar>Cancelar</button>
  </div>
</div>

<!-- sacola / finalizar -->
<div class="fundo" id="pedido" hidden>
  <div class="folha" role="dialog" aria-modal="true" aria-labelledby="pedido-titulo">
    <div class="folha-topo">
      <h2 id="pedido-titulo">Seu pedido</h2>
      <button class="x" data-fechar aria-label="Fechar">×</button>
    </div>
    <ul id="linhas" class="linhas"></ul>
    <p class="totais"><span>Total dos itens</span><strong id="subtotal">R$ 0,00</strong></p>
    <p class="nota" id="nota-taxa"></p>

    <form id="form" novalidate>
      <fieldset class="tipo" id="tipo">
        <legend>Como você quer receber?</legend>
        <label><input type="radio" name="tipo" id="tipo-entrega" value="entrega" checked> Entrega</label>
        <label><input type="radio" name="tipo" id="tipo-retirada" value="retirada"> Retirar no local</label>
      </fieldset>
      <label>Seu nome<input id="cli-nome" autocomplete="name" required></label>
      <div id="bloco-end">
        <label>Endereço (rua, número e bairro)<input id="cli-end" autocomplete="street-address"></label>
        <label>Ponto de referência (opcional)<input id="cli-ref"></label>
      </div>
      <label>Pagamento<select id="cli-pag"></select></label>
      <label id="bloco-troco" hidden>Troco para quanto? (opcional)<input id="cli-troco" inputmode="decimal" placeholder="Ex.: 100"></label>
      <label>Observação (opcional)<textarea id="cli-obs" rows="2" placeholder="Ex.: carne bem passada, sem cebola"></textarea></label>
      <p class="erro" id="erro" hidden></p>
      <a class="enviar" id="enviar" href="#" target="_blank" rel="noopener">Enviar pedido no WhatsApp</a>
      <p class="nota" id="nota-num"></p>
      <p class="nota" id="nota-sistema" hidden></p>
      <p class="nota">Seu nome e endereço servem só para preparar e entregar este pedido. <a href="__PRIVACIDADE__" target="_blank" rel="noopener">Como cuidamos dos seus dados</a></p>
    </form>
  </div>
</div>

`;

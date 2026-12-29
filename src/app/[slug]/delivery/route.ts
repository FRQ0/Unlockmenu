// Delivery do estabelecimento: link próprio (ex.: /espetaria-do-fabinho/delivery) para pôr no
// Instagram e no Google. Cardápio, preços e fotos vêm do painel; o pedido vai pelo WhatsApp do
// estabelecimento e, se existir a mesa "Delivery", entra também na comanda, na cozinha e no caixa.
//
// Página leve de propósito: HTML pronto, com o estilo e o script do delivery dentro dela, sem o
// React/Next no navegador. O celular baixa um arquivo só (uns 15 KB) e o cardápio aparece na hora.
import { readFileSync } from "node:fs";
import path from "node:path";
import { cardapioPublico, tenantPublico } from "@/lib/public-data";
import { normalizar, pedeEspeto } from "@/lib/espeto";
import { acharMesaDelivery, ajustesDelivery, ehDomingo } from "@/lib/delivery";
import { adminClient } from "@/lib/supabase/admin";
import { tenantHas, type TenantPlano } from "@/lib/plans";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ slug: string }> };

// estilo e script do delivery: lidos uma vez por servidor e colocados dentro da página
const PUBLICO = path.join(process.cwd(), "public", "delivery-app");
let arquivos: { css: string; js: string } | null = null;
function arquivosDelivery() {
  if (!arquivos) {
    arquivos = {
      css: readFileSync(path.join(PUBLICO, "estilo.css"), "utf8").replace(/<\/style/gi, "<\\/style"),
      js: readFileSync(path.join(PUBLICO, "app.js"), "utf8").replace(/<\/script/gi, "<\\/script"),
    };
  }
  return arquivos;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const logoDe = (t: { nome: string; logo_url: string | null }) => (/fabinho/i.test(t.nome) ? "/brand/fabinho-logo.webp" : t.logo_url);
const cor = (c: string | null | undefined) => (c && /^#[0-9a-fA-F]{6}$/.test(c) ? c : null);
// WhatsApp guardado sem o 55: completa para o link do wa.me
const whats = (n: string | null) => (!n ? "" : n.length <= 11 ? `55${n}` : n);

function html(corpo: string, status = 200) {
  return new Response(corpo, {
    status,
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "private, no-cache, no-store, max-age=0, must-revalidate" },
  });
}

const casca = (titulo: string, meio: string) =>
  `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><meta name="robots" content="noindex"><title>${esc(titulo)}</title><style>body{margin:0;min-height:100dvh;display:flex;align-items:center;justify-content:center;font:16px/1.5 system-ui,sans-serif;background:#F3EEE6;color:#0E1116;text-align:center;padding:24px}</style></head><body><main>${meio}</main></body></html>`;

export async function GET(req: Request, { params }: Ctx) {
  const { slug } = await params;
  const tenant = await tenantPublico(slug);
  if (!tenant) return html(casca("Página não encontrada", `<h1>Página não encontrada</h1><p>Confira o endereço.</p>`), 404);
  if (!tenant.ativo) {
    return html(casca(tenant.nome, `<p><strong>${esc(tenant.nome)}</strong></p><h1>Cardápio indisponível no momento</h1><p>Por favor, chame alguém da equipe.</p>`));
  }
  const nonce = req.headers.get("x-nonce") ?? "";
  const ajustes = ajustesDelivery(tenant.slug);

  // tudo de uma vez: cardápio, mesas e plano (antes eram duas idas ao banco, uma depois da outra)
  const db = adminClient();
  const [{ categorias, produtos }, { data: mesas }, { data: cfg }] = await Promise.all([
    cardapioPublico(tenant),
    db.from("tables").select("id,nome").eq("tenant_id", tenant.id).eq("ativa", true),
    db.from("tenants").select("plano,status,trial_ends_at,infinitepay_handle").eq("id", tenant.id).maybeSingle(),
  ]);

  // caixa ligado = existe a mesa "Delivery"; pagar online = InfiniteTag cadastrada e plano com pagamentos
  const plano = cfg as (TenantPlano & { infinitepay_handle: string | null }) | null;
  const caixaLigado = !!plano && tenantHas(plano, "pedidos") && (!!ajustes.soSistema || !!acharMesaDelivery((mesas ?? []) as { nome: string }[]));
  const pagarOnline = caixaLigado && !!plano && tenantHas(plano, "pagamentos") && !!plano.infinitepay_handle;
  const catEspeto = categorias.find((c) => normalizar(c.nome) === "espetinhos")?.nome;
  const cardapio = categorias
    .map((c) => ({
      categoria: c.nome,
      // esgotado aparece como "Esgotado hoje" no fim da lista (antes sumia sem explicação)
      itens: produtos
        .filter((p) => p.categoria_id === c.id)
        .sort((a, b) => Number(!a.disponivel) - Number(!b.disponivel))
        .map((p) => ({
          ...(p.disponivel ? {} : { disponivel: false }),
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
  const origem = new URL(req.url).origin;
  const logoAbs = logo ? new URL(logo, origem).href : "";
  const titulo = `Delivery · ${tenant.nome}`;
  const descricao = ajustes.soSistema ? `Peça no ${tenant.nome} pelo celular. O pedido vai direto para a nossa cozinha.` : `Peça no ${tenant.nome} pelo celular. O pedido chega pronto no WhatsApp.`;
  // Espetaria do Fabinho: cores fixas tiradas do logo (regras .casa-fabinho no estilo.css)
  const fabinho = /fabinho/i.test(tenant.nome);
  const estilo = fabinho ? "" : [cor(tenant.cor_primaria) ? `--verm:${cor(tenant.cor_primaria)}` : "", cor(tenant.cor_secundaria) ? `--amar:${cor(tenant.cor_secundaria)}` : ""].filter(Boolean).join(";");
  const sub = caixaLigado ? "Faça seu pedido aqui e ele vai direto para a nossa cozinha." : "Faça seu pedido aqui e ele chega pronto no nosso WhatsApp.";
  const { css, js } = arquivosDelivery();
  const n = nonce ? ` nonce="${esc(nonce)}"` : "";

  const corpo = CORPO.replace("__NOME__", esc(tenant.nome))
    .replace("__SUB__", esc(sub))
    .replace("__PRIVACIDADE__", `/${tenant.slug}/privacidade`)
    .replace("__LOGO__", logo ? `<img src="${esc(logo)}" alt="" class="logo" width="88" height="88" fetchpriority="high">` : "");

  const pagina = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content">
<meta name="theme-color" content="${fabinho ? "#4E1A0F" : "#F3EEE6"}">
<title>${esc(titulo)}</title>
<meta name="description" content="${esc(descricao)}">
<meta name="robots" content="index, follow">
<meta property="og:title" content="${esc(titulo)}">
<meta property="og:description" content="Faça seu pedido pelo celular.">
${logoAbs ? `<meta property="og:image" content="${esc(logoAbs)}"><link rel="icon" href="${esc(logo!)}">` : ""}
<style>${css}</style>
</head><body${fabinho ? ' class="casa-fabinho"' : ""}>
<div${estilo ? ` style="${esc(estilo)}"` : ""}${ajustes.soSistema ? ' class="facil"' : ""}>${corpo}</div>
<script id="delivery-dados" type="application/json"${n}>${dados}</script>
<script${n}>${js}</script>
</body></html>`;
  return html(pagina);
}

const CORPO = `<header class="topo">
  __LOGO__
  <div>
    <h1 id="nome-loja">__NOME__</h1>
    <p class="sub">__SUB__</p>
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
      <label>Seu telefone (WhatsApp)<input id="cli-tel" type="tel" inputmode="tel" autocomplete="tel" placeholder="(34) 99999-9999" required></label>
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
      <p class="nota">Seu nome, telefone e endereço servem só para preparar e entregar este pedido. <a href="__PRIVACIDADE__" target="_blank" rel="noopener">Como cuidamos dos seus dados</a></p>
    </form>
  </div>
</div>
`;

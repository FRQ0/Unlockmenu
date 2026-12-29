// Cardápio de delivery: monta a lista, guarda a sacola e manda o pedido pronto no WhatsApp.
// Dados: no site avulso vêm de cardapio.js (LOJA e CARDAPIO); dentro do sistema do bar vêm
// do bloco <script id="delivery-dados" type="application/json"> que a página escreve.
{
  const _el = document.getElementById("delivery-dados");
  const _d = _el ? JSON.parse(_el.textContent) : null;
  const L = _d ? _d.loja : LOJA;
  const C = _d ? _d.cardapio : CARDAPIO;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const real = (n) => "R$ " + Number(n).toFixed(2).replace(".", ",");
  const slug = (s) => s.toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "").replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");

  // produtos com id
  const cats = C.map((c) => ({
    ...c,
    id: slug(c.categoria),
    itens: c.itens.map((i) => ({ ...i, id: slug(i.nome), esgotado: i.disponivel === false })),
  })).filter((c) => c.itens.length);
  const porId = new Map(cats.flatMap((c) => c.itens.map((i) => [i.id, i])));

  // opções de escolha (ex.: jantinha com espeto -> categoria Espetinhos)
  const opcoesDe = (item) => {
    const c = cats.find((x) => x.categoria === item.escolher);
    return c ? c.itens.filter((i) => !i.esgotado) : [];
  };
  const curto = (nome) => nome.replace(/^\s*espetinhos?\s+(de\s+)?/i, "").trim() || nome;
  // preço segue o espetinho escolhido: preço do prato + diferença para o espetinho mais barato
  const precoLinha = (item, escolha) => {
    if (!escolha) return item.preco;
    const ops = opcoesDe(item);
    const esp = ops.find((o) => o.id === escolha);
    const base = Math.min(...ops.map((o) => o.preco));
    return item.preco + Math.max(0, (esp ? esp.preco : base) - base);
  };

  // sacola: chave = id do produto (+ "|" + escolha)
  let sacola = {};
  const LS = "delivery-" + ((L.sistemaDoBar && L.sistemaDoBar.slug) || "loja") + "-v1";
  const campos = ["cli-nome", "cli-tel", "cli-end", "cli-ref", "cli-pag", "cli-troco", "cli-obs"].filter((c) => document.getElementById(c));

  const linhas = () => Object.entries(sacola).filter(([, q]) => q > 0).map(([k, q]) => {
    const [id, escolha] = k.split("|");
    const item = porId.get(id);
    if (!item || item.esgotado) return null;
    const esp = escolha ? porId.get(escolha) : null;
    if (esp && esp.esgotado) return null;
    return { k, q, item, esp, preco: precoLinha(item, escolha) };
  }).filter(Boolean);

  const total = () => linhas().reduce((s, l) => s + l.preco * l.q, 0);
  const qtdItem = (id) => Object.entries(sacola).reduce((s, [k, q]) => s + (k.split("|")[0] === id ? q : 0), 0);

  function estado() {
    const f = {};
    for (const c of campos) f[c] = $(c).value;
    f.tipo = $("tipo-retirada").checked ? "retirada" : "entrega";
    return { sacola, f };
  }
  function salvar() {
    try { localStorage.setItem(LS, JSON.stringify(estado())); } catch {}
  }
  function carregar(d) {
    if (!d) return;
    if (d.sacola && typeof d.sacola === "object") sacola = d.sacola;
    if (d.f) {
      for (const c of campos) if (typeof d.f[c] === "string") $(c).value = d.f[c];
      if (d.f.tipo === "retirada" && L.retirada) $("tipo-retirada").checked = true;
    }
  }

  // ---------- tela ----------
  // destaque grande no topo (ex.: frango assado no domingo)
  function blocoDestaque() {
    const d = L.destaque;
    const i = d && porId.get(slug(d.nome));
    if (!i) return "";
    return `
      <section class="destaque" aria-label="Destaque de hoje">
        ${i.foto ? `<img src="${esc(i.foto)}" alt="">` : ""}
        <div class="item">
          <div class="info">
            <p class="selo">${esc(d.selo || "Destaque de hoje")}</p>
            <h3>${esc(i.nome)}</h3>
            ${i.desc ? `<p>${esc(i.desc)}</p>` : ""}
            <div class="preco">${real(i.preco)}</div>
            ${i.esgotado ? `<p class="esgotado">Esgotado hoje</p>` : ""}
          </div>
          ${i.esgotado ? "" : `<div class="qtd" data-id="${i.id}"></div>`}
        </div>
      </section>`;
  }

  function desenharLista() {
    $("cats").innerHTML = cats.map((c) => `<a href="#${c.id}" data-cat="${c.id}">${esc(c.categoria)}</a>`).join("");
    $("lista").innerHTML = blocoDestaque() + cats.map((c) => `
      <section id="${c.id}">
        <h2>${esc(c.categoria)}</h2>
        ${c.itens.map((i) => `
          <div class="item${i.esgotado ? " acabou" : ""}">
            <div class="info">
              <h3>${esc(i.nome)}</h3>
              ${i.desc ? `<p>${esc(i.desc)}</p>` : ""}
              ${i.escolher && !i.esgotado ? `<p>Você escolhe o espetinho.</p>` : ""}
              <div class="preco">${real(i.preco)}</div>
              ${i.esgotado ? `<p class="esgotado">Esgotado hoje</p>` : ""}
            </div>
            ${i.foto ? `<img src="${esc(i.foto)}" alt="" loading="lazy">` : ""}
            ${i.esgotado ? "" : `<div class="qtd" data-id="${i.id}"></div>`}
          </div>`).join("")}
      </section>`).join("");
  }

  function desenharQtds() {
    for (const el of document.querySelectorAll(".item .qtd")) {
      const q = qtdItem(el.dataset.id);
      el.innerHTML = q
        ? `<button class="menos" data-menos="${el.dataset.id}" aria-label="Tirar um">−</button><span>${q}</span><button data-mais="${el.dataset.id}" aria-label="Pôr mais um">+</button>`
        : `<button data-mais="${el.dataset.id}" aria-label="Adicionar">+</button>`;
    }
    const ls = linhas();
    const n = ls.reduce((s, l) => s + l.q, 0);
    $("abrir-sacola").hidden = n === 0;
    $("sacola-qtd").textContent = n === 1 ? "1 item" : `${n} itens`;
    $("sacola-total").textContent = real(total());
  }

  function desenharPedido() {
    const ls = linhas();
    $("linhas").innerHTML = ls.length ? ls.map((l) => `
      <li>
        <div class="nm">${esc(l.item.nome)}${l.esp ? `<small>Espetinho: ${esc(curto(l.esp.nome))}</small>` : ""}<small>${real(l.preco * l.q)}</small></div>
        <div class="qtd"><button class="menos" data-lmenos="${esc(l.k)}" aria-label="Tirar um">−</button><span>${l.q}</span><button data-lmais="${esc(l.k)}" aria-label="Pôr mais um">+</button></div>
      </li>`).join("") : `<li>Sua sacola está vazia.</li>`;
    const entrega = $("tipo-entrega").checked;
    const taxa = entrega && typeof L.taxaEntrega === "number" ? L.taxaEntrega : 0;
    $("subtotal").textContent = real(total() + taxa);
    $("nota-taxa").textContent = !entrega ? "Retirada no local, sem taxa."
      : typeof L.taxaEntrega === "number" ? `Já com a taxa de entrega de ${real(L.taxaEntrega)}.`
      : "A taxa de entrega é combinada pelo WhatsApp.";
    $("bloco-end").hidden = !entrega;
    $("bloco-troco").hidden = $("cli-pag").value !== "Dinheiro";
    $("enviar").href = linkWhats();
  }

  function mensagem() {
    const entrega = $("tipo-entrega").checked;
    const ls = linhas();
    const taxa = entrega && typeof L.taxaEntrega === "number" ? L.taxaEntrega : 0;
    const t = [];
    t.push(`*Pedido · ${L.nome}*`, "");
    for (const l of ls) {
      t.push(`${l.q}x ${l.item.nome}${l.esp ? ` (${curto(l.esp.nome)})` : ""} · ${real(l.preco * l.q)}`);
    }
    t.push("");
    if (taxa) t.push(`Taxa de entrega: ${real(taxa)}`);
    t.push(`*Total: ${real(total() + taxa)}*`);
    if (entrega && !taxa) t.push("(taxa de entrega a combinar)");
    t.push("");
    t.push(entrega ? "*Entrega*" : "*Vou retirar no local*");
    t.push(`Nome: ${$("cli-nome").value.trim()}`);
    if (entrega) {
      t.push(`Endereço: ${$("cli-end").value.trim()}`);
      if ($("cli-ref").value.trim()) t.push(`Referência: ${$("cli-ref").value.trim()}`);
    }
    let pag = `Pagamento: ${$("cli-pag").value === "online" ? "online pelo link (Pix ou cartão)" : $("cli-pag").value}`;
    if ($("cli-pag").value === "Dinheiro" && $("cli-troco").value.trim()) pag += ` (troco para R$ ${$("cli-troco").value.trim()})`;
    t.push(pag);
    if ($("cli-obs").value.trim()) t.push(`Obs.: ${$("cli-obs").value.trim()}`);
    return t.join("\n");
  }

  function linkWhats() {
    const num = String(L.whatsapp || "").replace(/\D/g, "");
    return `https://wa.me/${num}?text=${encodeURIComponent(mensagem())}`;
  }

  function problema() {
    if (!linhas().length) return "Escolha pelo menos um item.";
    if (!$("cli-nome").value.trim()) return "Escreva seu nome.";
    if ($("cli-tel") && L.soSistema && $("cli-tel").value.replace(/\D/g, "").length < 10) return "Escreva seu telefone com DDD, para o bar falar com você se precisar.";
    if ($("tipo-entrega").checked && !$("cli-end").value.trim()) return "Escreva o endereço da entrega.";
    return "";
  }

  // ---------- ações ----------
  let paraEscolher = null;
  function mais(id) {
    const item = porId.get(id);
    if (!item || item.esgotado) return;
    if (item.escolher) {
      paraEscolher = item;
      $("escolha-opcoes").innerHTML = opcoesDe(item).map((o) =>
        `<button data-escolha="${o.id}">${esc(curto(o.nome))}${precoLinha(item, o.id) !== item.preco ? ` · ${real(precoLinha(item, o.id))}` : ""}</button>`).join("");
      abrir("escolha");
      return;
    }
    sacola[id] = (sacola[id] || 0) + 1;
    mudou();
  }
  function menos(id) {
    // tira primeiro a última linha desse produto
    const k = Object.keys(sacola).filter((x) => x.split("|")[0] === id && sacola[x] > 0).pop();
    if (k) mudaLinha(k, -1);
  }
  function mudaLinha(k, d) {
    sacola[k] = Math.max(0, (sacola[k] || 0) + d);
    if (!sacola[k]) delete sacola[k];
    mudou();
  }
  // ref do pedido: muda quando o pedido muda; o sistema do bar não grava a mesma ref duas vezes
  const novaRef = () => Math.random().toString(36).slice(2, 12).padEnd(10, "0");
  // tentou enviar e não deu certo (internet caiu): a mesma ref vale até um pedido entrar, também se a
  // página recarregar. Assim o mesmo pedido mandado de novo não entra duas vezes na cozinha.
  const REF_KEY = LS + "-ref";
  const refGuardada = () => { try { return sessionStorage.getItem(REF_KEY); } catch { return null; } };
  let ref = refGuardada() || novaRef();
  const travarRef = () => { try { sessionStorage.setItem(REF_KEY, ref); } catch {} };
  const soltarRef = () => { try { sessionStorage.removeItem(REF_KEY); } catch {} ref = novaRef(); };

  function mudou() {
    if (!refGuardada()) ref = novaRef();
    desenharQtds();
    if (!$("pedido").hidden) desenharPedido();
    salvar();
    window.claude?.hot?.snapshot?.(estado);
  }

  let ultimoFoco = null;
  function abrir(id) {
    ultimoFoco = document.activeElement;
    $(id).hidden = false;
    document.body.style.overflow = "hidden";
    $(id).querySelector("button, a, input")?.focus();
  }
  function fechar(id) {
    $(id).hidden = true;
    if ($("pedido").hidden && $("escolha").hidden) document.body.style.overflow = "";
    ultimoFoco?.focus?.();
  }

  document.addEventListener("click", (e) => {
    const b = e.target.closest("button, a");
    if (!b) {
      if (e.target.classList.contains("fundo")) fechar(e.target.id);
      return;
    }
    if (b.dataset.mais) mais(b.dataset.mais);
    else if (b.dataset.menos) menos(b.dataset.menos);
    else if (b.dataset.lmais) mudaLinha(b.dataset.lmais, 1);
    else if (b.dataset.lmenos) mudaLinha(b.dataset.lmenos, -1);
    else if (b.dataset.escolha && paraEscolher) {
      const k = paraEscolher.id + "|" + b.dataset.escolha;
      sacola[k] = (sacola[k] || 0) + 1;
      paraEscolher = null;
      fechar("escolha");
      mudou();
    } else if (b.hasAttribute("data-fechar")) fechar(b.closest(".fundo").id);
    else if (b.id === "abrir-sacola") { desenharPedido(); abrir("pedido"); }
    else if (b.id === "enviar") {
      const p = problema();
      $("erro").hidden = !p;
      $("erro").textContent = p;
      if (p) { e.preventDefault(); return; }
      if (L.caixaLigado && !b.dataset.whats) { e.preventDefault(); fazerPedido(); return; }
      b.href = linkWhats();
      if (!L.caixaLigado) mandarProSistema();
    }
  });

  // manda também para o sistema do bar (se a chave estiver ligada). O WhatsApp sai de qualquer jeito.
  function corpoPedido() {
    const sb = L.sistemaDoBar;
    const entrega = $("tipo-entrega").checked;
    const v = (id) => $(id).value.trim() || undefined;
    const online = $("cli-pag").value === "online";
    return {
      slug: sb.slug,
      ref,
      ...(online ? { pagarOnline: true } : {}),
      itens: linhas().map((l) => ({ nome: l.item.nome, qtd: l.q, ...(l.esp ? { espeto: l.esp.nome } : {}) })),
      cliente: {
        nome: $("cli-nome").value.trim(),
        ...($("cli-tel") && v("cli-tel") ? { telefone: v("cli-tel") } : {}),
        tipo: entrega ? "entrega" : "retirada",
        ...(entrega ? { endereco: v("cli-end"), referencia: v("cli-ref") } : {}),
        pagamento: online ? "online" : $("cli-pag").value,
        ...($("cli-pag").value === "Dinheiro" ? { troco: v("cli-troco") } : {}),
        obs: v("cli-obs"),
      },
    };
  }

  // pedido direto no sistema do bar (caixa ligado): cai na comanda e na cozinha; pagando online, abre o link
  let enviando = false;
  async function fazerPedido() {
    if (enviando) return;
    enviando = true;
    const bt = $("enviar");
    const rotulo = bt.textContent;
    bt.textContent = "Enviando…";
    const nota = $("nota-sistema");
    travarRef();
    const corpo = JSON.stringify(corpoPedido());
    const parar = new AbortController();
    const prazo = setTimeout(() => parar.abort(), 20000);
    try {
      let r;
      try {
        r = await fetch(L.sistemaDoBar.endereco, { method: "POST", headers: { "content-type": "text/plain" }, body: corpo, signal: parar.signal });
      } catch {
        throw new Error("A internet caiu ou está lenta. Toque de novo para enviar: se o pedido já tiver chegado, ele não entra duas vezes");
      }
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        // erro de dados (item acabou etc.): a pessoa vai mudar o pedido, então vale ref nova
        if (r.status >= 400 && r.status < 500 && r.status !== 429) soltarRef();
        throw new Error(String(j.error || "Não deu para enviar o pedido.").replace(/\.$/, "") + (j.faltando ? " (" + j.faltando.join(", ") + ")" : ""));
      }
      const numero = ref.slice(0, 6).toUpperCase();
      if (j.link_url) { try { sessionStorage.setItem("delivery-link-" + ref, j.link_url); } catch {} }
      const link = j.link_url || (j.repetido ? (() => { try { return sessionStorage.getItem("delivery-link-" + ref); } catch { return null; } })() : null);
      soltarRef();
      sacola = {};
      salvar();
      desenharQtds();
      if (link) {
        nota.hidden = false;
        nota.textContent = "Pedido recebido. Abrindo o pagamento…";
        location.href = link;
        return;
      }
      mostrarFeito(j.pagamento_online === false, numero);
    } catch (err) {
      $("erro").hidden = false;
      $("erro").textContent = err.message + ".";
      const num = String(L.whatsapp || "").replace(/\D/g, "");
      if (num && !L.soSistema) {
        bt.dataset.whats = "1";
        bt.href = linkWhats();
        bt.textContent = "Mandar pelo WhatsApp";
        return;
      }
      bt.textContent = rotulo;
    } finally {
      clearTimeout(prazo);
      enviando = false;
    }
  }

  function mostrarFeito(semLink, numero) {
    const num = String(L.whatsapp || "").replace(/\D/g, "");
    $("form").hidden = true;
    $("linhas").innerHTML = "";
    let f = $("feito");
    if (!f) { f = document.createElement("div"); f.id = "feito"; f.className = "feito"; $("form").after(f); }
    f.innerHTML = `<h3>Pedido recebido!</h3>` + (numero ? `<p class="numero">Pedido nº <b>${esc(numero)}</b></p>` : "") + `<p>Ele já foi para a cozinha do ${esc(L.nome)}.</p>` +
      (semLink ? `<p>O pagamento online não abriu agora. Pague na entrega ou na retirada.</p>` : "") +
      (num ? `<a class="enviar" href="https://wa.me/${num}" target="_blank" rel="noopener">Falar com o bar no WhatsApp</a>` : "");
  }

  function mandarProSistema() {
    const sb = L.sistemaDoBar;
    if (!sb || !sb.ligado || !sb.endereco) return;
    const entrega = $("tipo-entrega").checked;
    const v = (id) => $(id).value.trim() || undefined;
    const corpo = {
      slug: sb.slug,
      ref,
      itens: linhas().map((l) => ({ nome: l.item.nome, qtd: l.q, ...(l.esp ? { espeto: l.esp.nome } : {}) })),
      cliente: {
        nome: $("cli-nome").value.trim(),
        tipo: entrega ? "entrega" : "retirada",
        ...(entrega ? { endereco: v("cli-end"), referencia: v("cli-ref") } : {}),
        pagamento: $("cli-pag").value,
        ...($("cli-pag").value === "Dinheiro" ? { troco: v("cli-troco") } : {}),
        obs: v("cli-obs"),
      },
    };
    const nota = $("nota-sistema");
    nota.hidden = false;
    nota.textContent = "Registrando o pedido no caixa do bar…";
    fetch(sb.endereco, { method: "POST", headers: { "content-type": "text/plain" }, body: JSON.stringify(corpo), keepalive: true })
      .then((r) => r.json().then((j) => ({ ok: r.ok, st: r.status, j })))
      .then(({ ok, st, j }) => {
        if (ok) { nota.textContent = "Pedido registrado também no caixa do bar."; return; }
        if (st === 409) { nota.hidden = true; return; } // caixa desligado no bar: vale só o WhatsApp
        const motivo = String(j.error || "erro").replace(/\.$/, "") + (j.faltando ? " (" + j.faltando.join(", ") + ")" : "");
        nota.textContent = "Não entrou no caixa do bar: " + motivo + ". O pedido vale pelo WhatsApp do mesmo jeito.";
      })
      .catch(() => { nota.textContent = "Não deu para falar com o caixa do bar agora. O WhatsApp vale do mesmo jeito."; });
  }

  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (!$("escolha").hidden) fechar("escolha");
    else if (!$("pedido").hidden) fechar("pedido");
  });

  $("form").addEventListener("input", () => { if (!refGuardada()) ref = novaRef(); $("erro").hidden = true; desenharPedido(); salvar(); window.claude?.hot?.snapshot?.(estado); });
  $("form").addEventListener("change", () => { desenharPedido(); salvar(); });
  $("form").addEventListener("submit", (e) => e.preventDefault());

  // categoria ativa no topo
  const navObs = new IntersectionObserver((ents) => {
    for (const en of ents) if (en.isIntersecting) {
      for (const a of document.querySelectorAll(".cats a")) a.classList.toggle("ativo", a.dataset.cat === en.target.id);
      const nav = $("cats"), a = nav.querySelector(`a[data-cat="${en.target.id}"]`);
      if (a && (a.offsetLeft < nav.scrollLeft || a.offsetLeft + a.offsetWidth > nav.scrollLeft + nav.clientWidth)) nav.scrollTo({ left: Math.max(0, a.offsetLeft - 16), behavior: "smooth" });
    }
  }, { rootMargin: "-70px 0px -70% 0px" });

  // ---------- início ----------
  function iniciar(dados) {
    $("nome-loja").textContent = L.nome;
    document.title = L.nome + " · Pedido";
    if (L.aviso) { $("aviso").textContent = L.aviso; $("aviso").hidden = false; }
    if (L.instagram) { $("insta").href = "https://instagram.com/" + L.instagram; $("insta").textContent = "@" + L.instagram; }
    else $("insta").hidden = true;
    if (!L.entrega) { $("tipo-entrega").closest("label").hidden = true; $("tipo-retirada").checked = true; }
    if (!L.retirada) $("tipo-retirada").closest("label").hidden = true;
    if (!L.entrega || !L.retirada) $("tipo").hidden = true;
    $("cli-pag").innerHTML = (L.pagarOnline ? `<option value="online">Pagar agora pelo celular (Pix ou cartão)</option>` : "") +
      L.pagamentos.map((p) => `<option>${esc(p)}</option>`).join("");
    if (L.caixaLigado) {
      $("enviar").textContent = "Fazer pedido";
      const sub = document.querySelector(".topo .sub");
      if (sub) sub.textContent = "Faça seu pedido aqui e ele vai direto para a nossa cozinha.";
    }
    $("nota-num").textContent = L.caixaLigado ? "O pedido vai direto para a cozinha do bar." : String(L.whatsapp || "").replace(/\D/g, "")
      ? "O WhatsApp abre com a mensagem pronta. É só tocar em enviar."
      : "Teste: o número do bar ainda não foi colocado, então o WhatsApp vai pedir para você escolher o contato.";

    desenharLista();
    if (L.soSistema && !$("cats-guia")) {
      const g = document.createElement("p");
      g.id = "cats-guia";
      g.className = "cats-guia";
      g.textContent = "Arraste para o lado para ver tudo →";
      $("cats").before(g);
    }
    let salvo = dados && dados.sacola ? dados : null;
    if (!salvo) { try { salvo = JSON.parse(localStorage.getItem(LS) || "null"); } catch {} }
    carregar(salvo);
    desenharQtds();
    for (const s of document.querySelectorAll("main section")) navObs.observe(s);
  }

  const h = window.claude?.hot;
  if (h?.ready) h.ready((d) => iniciar(d));
  else iniciar(null);
}

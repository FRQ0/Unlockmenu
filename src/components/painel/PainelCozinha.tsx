"use client";
// Tela da cozinha: funciona num tablet/celular barato (tela grande, som) e/ou imprime
// a comanda numa impressora térmica. Tempo real via Supabase (RLS) + consulta a cada 10 s.
import { useCallback, useEffect, useRef, useState } from "react";
import { ChefHat, CircleHelp, Printer, Volume2, Wifi, WifiOff, X } from "lucide-react";
import { autenticarRealtime, realtimeClient } from "@/lib/supabase/browser";
import { acompanharSom, audioPronto, liberarAudio, somFoiAtivadoAntes, tocar } from "./som";
import { api } from "./api";

type Item = { nome: string; quantidade: number; preco: number; observacao: string | null; cliente?: string | null; cozinha?: boolean };
// ficha vendida no caixa que sai na impressora da cozinha
type FichaJob = { tipo: "ficha"; codigo: string; nome: string; criado_em: string; qr: string; n: number; de: number };
type ContaJob = {
  tipo: "conta"; estabelecimento: string; mesa: string; cliente: string | null;
  itens: { nome: string; quantidade: number; valor: number }[]; total: number; pago: number; falta: number; quando: string;
};
type Job = Pedido | FichaJob | ContaJob;
const ehConta = (j: Job): j is ContaJob => "tipo" in j && j.tipo === "conta";
const ehFicha = (j: Job): j is FichaJob => "tipo" in j && (j as { tipo?: string }).tipo === "ficha";
/** Só o que a cozinha prepara: bebidas de categorias marcadas "não imprimir" ficam de fora. */
const daCozinha = (p: Pedido): Pedido => ({ ...p, itens: p.itens.filter((i) => i.cozinha !== false) });
type Pedido = { id: string; table_id: string; mesa: string; status: "novo" | "preparando" | "pronto" | "entregue" | "cancelado"; total: number; observacao: string | null; criado_em: string; garcom: string | null; itens: Item[] };

function ler(k: string) {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
}
function gravar(k: string, v: string) {
  try {
    localStorage.setItem(k, v);
  } catch {}
}

export function PainelCozinha({ tenantId, nomeEstabelecimento, inicial, comFichas = false }: { tenantId: string; nomeEstabelecimento: string; inicial: Pedido[]; comFichas?: boolean }) {
  const [pedidos, setPedidos] = useState<Pedido[]>(inicial);
  const [online, setOnline] = useState(true);
  const [somOn, setSomOn] = useState(false);
  const [somJaUsado, setSomJaUsado] = useState(false);
  const [autoPrint, setAutoPrint] = useState(false);
  const [imprimindo, setImprimindo] = useState<Job | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [guia, setGuia] = useState(false);
  const [papel, setPapel] = useState<58 | 80>(80);
  const conhecidos = useRef(new Set(inicial.map((p) => p.id)));
  const fila = useRef<Job[]>([]);
  const autoRef = useRef(false);
  const [ultimaImpressao, setUltimaImpressao] = useState<string | null>(null);
  const [impressas, setImpressas] = useState(0);
  const [escondida, setEscondida] = useState(false);

  useEffect(() => {
    setSomJaUsado(somFoiAtivadoAntes());
    const parar = acompanharSom(setSomOn);
    setPapel(ler("cozinha_papel") === "58" ? 58 : 80);
    const v = ler("cozinha_autoprint") === "1";
    setAutoPrint(v);
    autoRef.current = v;
    return () => {
      parar();
    };
  }, []);

  // impressão: um ticket por vez
  const imprimirProximo = useCallback(() => {
    const p = fila.current.shift();
    if (p) setImprimindo(p);
  }, []);
  useEffect(() => {
    if (!imprimindo) return;
    const t = setTimeout(() => {
      window.print();
      setUltimaImpressao(new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }));
      setImpressas((n) => n + 1);
      setImprimindo(null);
      setTimeout(imprimirProximo, 300);
    }, 150);
    return () => clearTimeout(t);
  }, [imprimindo, imprimirProximo]);
  const imprimir = useCallback((p: Job) => {
    fila.current.push(p);
    setImprimindo((atual) => {
      if (atual) return atual;
      return fila.current.shift() ?? null;
    });
  }, []);

  const recarregar = useCallback(async () => {
    try {
      const r = await fetch("/api/app/pedidos", { cache: "no-store" });
      if (r.status === 401) return void (window.location.href = "/login");
      if (!r.ok) throw new Error();
      const { pedidos: lista } = (await r.json()) as { pedidos: Pedido[] };
      const novos = lista.filter((p) => p.status === "novo" && !conhecidos.current.has(p.id));
      lista.forEach((p) => conhecidos.current.add(p.id));
      if (novos.length) {
        if (audioPronto()) tocar("pedido");
        navigator.vibrate?.([300, 120, 300]);
        if (autoRef.current) novos.map(daCozinha).filter((p) => p.itens.length).forEach(imprimir);
      }
      setPedidos(lista);
      setOnline(true);
    } catch {
      setOnline(false);
    }
  }, [imprimir]);

  useEffect(() => {
    let vivo = true;
    let deb: ReturnType<typeof setTimeout> | null = null;
    const agendar = () => {
      if (deb) clearTimeout(deb);
      deb = setTimeout(recarregar, 150);
    };
    const sb = realtimeClient();
    const canal = sb.channel(`cozinha-${tenantId}`);
    (async () => {
      await autenticarRealtime();
      if (!vivo) return;
      canal.on("postgres_changes", { event: "*", schema: "public", table: "orders", filter: `tenant_id=eq.${tenantId}` }, agendar).subscribe((s) => setOnline(s === "SUBSCRIBED"));
    })();
    const poll = setInterval(recarregar, 10_000);
    // janela escondida/minimizada: o Chrome adormece a página; ao voltar, busca na hora
    const vis = () => {
      setEscondida(document.visibilityState !== "visible");
      if (document.visibilityState === "visible") recarregar();
    };
    document.addEventListener("visibilitychange", vis);
    const renovar = setInterval(autenticarRealtime, 45 * 60_000);
    return () => {
      vivo = false;
      clearInterval(poll);
      clearInterval(renovar);
      document.removeEventListener("visibilitychange", vis);
      sb.removeChannel(canal);
    };
  }, [tenantId, recarregar]);

  // notinha da conta pedida por qualquer aparelho da equipe: sai aqui
  useEffect(() => {
    let ocupado = false;
    const buscar = async () => {
      if (!autoRef.current || ocupado) return;
      ocupado = true;
      try {
        const r = await fetch("/api/app/impressoes", { method: "POST", cache: "no-store" });
        if (!r.ok) return;
        const { impressoes } = (await r.json()) as { impressoes: { conteudo: ContaJob }[] };
        for (const x of impressoes) if (x.conteudo?.tipo === "conta") imprimir(x.conteudo);
      } catch {
        // sem internet: tenta no próximo ciclo
      } finally {
        ocupado = false;
      }
    };
    buscar();
    const t = setInterval(buscar, 4000);
    return () => clearInterval(t);
  }, [imprimir]);

  // fichas vendidas no caixa (celular) saem aqui, se a impressão automática estiver ligada
  useEffect(() => {
    if (!comFichas) return;
    let ocupado = false;
    const buscar = async () => {
      if (!autoRef.current || ocupado) return;
      ocupado = true;
      try {
        const r = await fetch("/api/app/fichas/imprimir", { method: "POST", cache: "no-store" });
        if (!r.ok) return;
        const { vendas } = (await r.json()) as { vendas: { criado_em: string; fichas: { codigo: string; nome: string; cozinha?: boolean }[] }[] };
        if (!vendas.length) return;
        const QRCode = (await import("qrcode")).default;
        for (const v of vendas) {
          const fichas = v.fichas.filter((f) => f.cozinha !== false);
          for (const [k, f] of fichas.entries()) {
            const qr = await QRCode.toDataURL(f.codigo, { margin: 0, width: 220 });
            imprimir({ tipo: "ficha", codigo: f.codigo, nome: f.nome, criado_em: v.criado_em, qr, n: k + 1, de: fichas.length });
          }
        }
      } catch {
        // sem internet: tenta de novo no próximo ciclo (a venda continua na fila do banco)
      } finally {
        ocupado = false;
      }
    };
    buscar();
    const t = setInterval(buscar, 4000);
    const vis = () => document.visibilityState === "visible" && buscar();
    document.addEventListener("visibilitychange", vis);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", vis);
    };
  }, [comFichas, imprimir]);

  const daLista = pedidos.map(daCozinha).filter((p) => p.itens.length);

  return (
    <main className="p-3 lg:p-6">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="flex items-center gap-2 text-2xl font-extrabold tracking-tight"><ChefHat className="h-6 w-6" /> Cozinha</h1>
        <span className={`flex items-center gap-1.5 text-xs font-semibold ${online ? "text-estado-verde" : "text-estado-vermelho"}`}>
          {online ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />} {online ? "Ao vivo" : "Reconectando..."}
        </span>
        <div className="ml-auto flex flex-wrap gap-2">
          {!somOn && (
            <button onClick={async () => { if (await liberarAudio()) { setSomJaUsado(true); tocar("pedido"); } }} className="btn-primario animate-pulsar">
              <Volume2 className="h-4 w-4" /> {somJaUsado ? "Toque para religar o som" : "Ativar som"}
            </button>
          )}
          <label className="btn-secundario cursor-pointer select-none">
            <input
              type="checkbox"
              checked={autoPrint}
              onChange={(e) => { setAutoPrint(e.target.checked); autoRef.current = e.target.checked; gravar("cozinha_autoprint", e.target.checked ? "1" : "0"); }}
            />
            <Printer className="h-4 w-4" /> Imprimir automático
          </label>
          <button onClick={() => setGuia(true)} className="btn-secundario"><CircleHelp className="h-4 w-4" /> Impressora</button>
        </div>
      </div>
      {autoPrint && (
        <p className="mt-3 rounded-xl bg-estado-verde/10 p-3 text-sm font-semibold text-estado-verde">
          Impressão automática ligada{comFichas ? " (pedidos e fichas do caixa)" : ""}{ultimaImpressao ? ` · última às ${ultimaImpressao} (${impressas} hoje)` : " · aguardando o próximo pedido"}. Deixe esta janela aberta e sem minimizar.
        </p>
      )}
      {autoPrint && escondida && (
        <p className="mt-2 rounded-xl bg-estado-laranja/15 p-3 text-sm font-semibold text-estado-laranja">
          Esta janela está escondida: o Chrome pode segurar a impressão até ela voltar para a frente.
        </p>
      )}
      {erro && <p role="alert" className="mt-3 rounded-xl bg-estado-vermelho/10 p-3 text-sm font-semibold text-estado-vermelho">{erro}</p>}

      {/* a cozinha só pega a notinha impressa: sem "começar"/"pronto", só a lista para reimprimir */}
      <h2 className="mt-5 mb-2 text-sm font-bold uppercase tracking-wider text-grafite">Pedidos de hoje ({daLista.length})</h2>
      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {[...daLista].reverse().map((p) => (
          <li key={p.id} className="card overflow-hidden">
            <div className="flex items-center gap-2 bg-carvao px-4 py-2.5 text-papel">
              <span className="text-xl font-extrabold">{p.mesa}</span>
              <span className="text-xs opacity-80">{p.garcom ? `· ${p.garcom}` : ""}</span>
              <span className="ml-auto font-mono text-sm font-bold tabular-nums">
                {new Date(p.criado_em).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}
              </span>
            </div>
            <ul className="space-y-1.5 px-4 py-3">
              {p.itens.map((i, k) => (
                <li key={k} className="text-lg leading-snug">
                  <strong className="font-extrabold">{i.quantidade}×</strong> {i.nome}
                  {i.cliente && <span className="ml-1 rounded bg-areia/30 px-1.5 text-sm font-bold">{i.cliente}</span>}
                  {i.observacao && <span className="block text-sm font-bold text-estado-vermelho">→ {i.observacao}</span>}
                </li>
              ))}
              {p.observacao && <li className="rounded-lg bg-areia/20 px-2 py-1 text-sm font-semibold">Obs.: {p.observacao}</li>}
            </ul>
            <div className="border-t border-pedra p-3">
              <button onClick={() => imprimir(p)} className="btn-secundario w-full"><Printer className="h-5 w-5" /> Imprimir de novo</button>
            </div>
          </li>
        ))}
        {!daLista.length && <li className="rounded-2xl border-2 border-dashed border-pedra p-6 text-center text-sm text-grafite sm:col-span-2 xl:col-span-3">Nenhum pedido ainda. Quando chegar, a notinha sai sozinha na impressora.</li>}
      </ul>

      {guia && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center sm:p-4">
          <div className="card max-h-[92dvh] w-full max-w-lg rolagem rounded-b-none p-5 pb-seguro sm:rounded-b-[18px] sm:pb-5">
            <div className="flex items-center">
              <h2 className="text-lg font-extrabold">Como ligar a impressora</h2>
              <button onClick={() => setGuia(false)} className="ml-auto p-2" aria-label="Fechar"><X className="h-5 w-5" /></button>
            </div>
            <div className="mt-3 flex items-center gap-2 text-sm">
              <span className="font-semibold">Largura do papel:</span>
              {([58, 80] as const).map((w) => (
                <button key={w} onClick={() => { setPapel(w); gravar("cozinha_papel", String(w)); }} className={`rounded-full px-3 py-1 font-semibold ${papel === w ? "bg-carvao text-papel" : "bg-papel"}`}>{w} mm</button>
              ))}
              <button
                onClick={() => imprimir({ id: "teste", table_id: "", mesa: "TESTE", status: "novo", total: 0, observacao: "Se saiu certinho, está tudo pronto!", criado_em: new Date().toISOString(), garcom: null, itens: [{ nome: "Pizza Margherita", quantidade: 2, preco: 0, observacao: "sem cebola" }] })}
                className="btn-escuro ml-auto px-3 py-1.5 text-xs"
              >
                <Printer className="h-3.5 w-3.5" /> Imprimir teste
              </button>
            </div>
            <div className="mt-4 space-y-4 text-sm leading-relaxed">
              <section className="rounded-xl bg-papel p-4">
                <p className="font-bold">Opção 1 · Sem impressora (mais simples)</p>
                <p className="text-grafite">Deixe um tablet ou celular na cozinha com esta tela aberta, o som ligado e a tela sempre acesa (Ajustes → Tela → Bloqueio automático: Nunca).</p>
              </section>
              <section className="rounded-xl bg-papel p-4">
                <p className="font-bold">Opção 2 · Computador + impressora térmica USB (imprime sozinho)</p>
                <a href="/instalar-cozinha.bat" download className="mt-2 flex items-center justify-center rounded-xl bg-carvao px-4 py-3 text-center font-bold text-white">Windows: baixar instalador automático (1 clique)</a>
                <p className="mt-1 text-xs text-grafite">Baixe no computador da cozinha, dê dois cliques no arquivo (se o Windows avisar, clique em “Mais informações” → “Executar assim mesmo”). Ele deixa a impressora como padrão, cria o atalho “Cozinha Pedidos” e abre esta tela. Depois é só entrar e marcar Imprimir automático. Ou faça manualmente:</p>
                <ol className="mt-1 list-decimal space-y-1 pl-5 text-grafite">
                  <li>Ligue a impressora no USB e instale o driver do fabricante (Elgin, Epson, Bematech, Knup...).</li>
                  <li>Nas configurações da impressora, escolha o papel de 80 mm (ou 58 mm).</li>
                  <li>Deixe ela como <strong>impressora padrão</strong> do computador.</li>
                  <li>Crie um atalho do Google Chrome e, em “Destino”, coloque no final: <code className="break-all rounded bg-white px-1">--kiosk-printing --disable-backgrounding-occluded-windows --disable-renderer-backgrounding --disable-background-timer-throttling</code></li>
                  <li>Abra o Chrome por esse atalho, entre nesta tela e marque <strong>Imprimir automático</strong>. Cada pedido novo sai sozinho, sem perguntar.</li>
                </ol>
              </section>
              <section className="rounded-xl bg-papel p-4">
                <p className="font-bold">Opção 3 · Celular/tablet Android + impressora Bluetooth</p>
                <ol className="mt-1 list-decimal space-y-1 pl-5 text-grafite">
                  <li>Pareie a impressora no Bluetooth do aparelho.</li>
                  <li>Instale o app gratuito <strong>RawBT</strong> e escolha a impressora nele.</li>
                  <li>Nesta tela, toque no ícone de impressora do pedido → escolha <strong>RawBT</strong> como impressora → Imprimir.</li>
                </ol>
                <p className="mt-1 text-xs text-grafite">No Android o celular sempre pergunta antes de imprimir (1 toque por pedido). Para sair 100% sozinho, use a opção 2.</p>
              </section>
              <p className="text-xs text-grafite">iPhone e iPad só imprimem em impressoras com AirPrint, e quase nenhuma impressora térmica tem. Para cozinha, prefira Android ou computador.</p>
            </div>
          </div>
        </div>
      )}

      {/* Ficha vendida no caixa: uma por impressão (a impressora corta entre elas) */}
      {imprimindo && ehFicha(imprimindo) && (
        <div className="ticket" style={{ width: papel === 58 ? "46mm" : "68mm", padding: "2mm 3mm 0 3mm", boxSizing: "content-box", textAlign: "center" }}>
          <style>{`@media print { @page { size: ${papel}mm auto; margin: 2mm; } }`}</style>
          <p style={{ fontWeight: 700, fontSize: 14 }}>{nomeEstabelecimento}</p>
          <p style={{ fontSize: 13, fontWeight: 700 }}>FICHA · vale 1 item{imprimindo.de > 1 ? ` · ${imprimindo.n}/${imprimindo.de}` : ""}</p>
          <p style={{ fontSize: papel === 58 ? 22 : 28, fontWeight: 900, margin: "8px 0", lineHeight: 1.15 }}>{imprimindo.nome}</p>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={imprimindo.qr} alt="" style={{ width: "30mm", height: "30mm", margin: "0 auto", display: "block" }} />
          <p style={{ fontSize: 24, fontWeight: 900, letterSpacing: 4, marginTop: 6 }}>{imprimindo.codigo}</p>
          <p style={{ fontSize: 13 }}>{new Date(imprimindo.criado_em).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</p>
          <div style={{ height: "10mm" }} />
        </div>
      )}

      {/* Notinha da conta para entregar ao cliente */}
      {imprimindo && ehConta(imprimindo) && (
        <div className="ticket" style={{ width: papel === 58 ? "46mm" : "68mm", padding: "2mm 3mm 0 3mm", boxSizing: "content-box" }}>
          <style>{`@media print { @page { size: ${papel}mm auto; margin: 2mm; } }`}</style>
          <p style={{ textAlign: "center", fontWeight: 800, fontSize: 15 }}>{imprimindo.estabelecimento}</p>
          <p style={{ textAlign: "center", fontSize: 13 }}>CONTA · NÃO É DOCUMENTO FISCAL</p>
          <p style={{ textAlign: "center", fontSize: 20, fontWeight: 900, margin: "6px 0 2px" }}>{imprimindo.mesa}{imprimindo.cliente ? ` · ${imprimindo.cliente}` : ""}</p>
          <p style={{ textAlign: "center", fontSize: 13 }}>{new Date(imprimindo.quando).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</p>
          <div style={{ borderTop: "2px dashed #000", margin: "8px 0" }} />
          {imprimindo.itens.map((i, k) => (
            <div key={k} style={{ display: "flex", gap: 6, fontSize: papel === 58 ? 13 : 15, margin: "4px 0" }}>
              <span style={{ fontWeight: 800 }}>{i.quantidade}x</span>
              <span style={{ flex: 1 }}>{i.nome}</span>
              <span style={{ whiteSpace: "nowrap" }}>{i.valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</span>
            </div>
          ))}
          <div style={{ borderTop: "2px dashed #000", margin: "8px 0" }} />
          <div style={{ display: "flex", fontSize: 20, fontWeight: 900 }}>
            <span style={{ flex: 1 }}>TOTAL</span><span>{imprimindo.total.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</span>
          </div>
          {imprimindo.pago > 0 && (
            <>
              <div style={{ display: "flex", fontSize: 15 }}><span style={{ flex: 1 }}>Já pago</span><span>{imprimindo.pago.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</span></div>
              <div style={{ display: "flex", fontSize: 17, fontWeight: 800 }}><span style={{ flex: 1 }}>Falta pagar</span><span>{imprimindo.falta.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</span></div>
            </>
          )}
          <p style={{ textAlign: "center", fontSize: 13, marginTop: 10 }}>Obrigado pela preferência!</p>
          <div style={{ height: "12mm" }} />
        </div>
      )}

      {/* Ticket para a impressora térmica (só aparece na impressão) */}
      {imprimindo && !ehFicha(imprimindo) && !ehConta(imprimindo) && (
        <div
          className="ticket"
          style={{ width: papel === 58 ? "46mm" : "68mm", padding: "2mm 3mm 0 3mm", minHeight: "75mm", boxSizing: "content-box" }}
        >
          <style>{`@media print { @page { size: ${papel}mm auto; margin: 2mm; } }`}</style>
          <p style={{ textAlign: "center", fontWeight: 700, fontSize: 14 }}>{nomeEstabelecimento}</p>
          <p style={{ textAlign: "center", fontSize: papel === 58 ? 30 : 40, fontWeight: 900, margin: "8px 0 4px", lineHeight: 1.1 }}>{imprimindo.mesa}</p>
          <p style={{ textAlign: "center", fontSize: 15, fontWeight: 700 }}>
            {new Date(imprimindo.criado_em).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}
            {imprimindo.garcom ? ` · ${imprimindo.garcom}` : ""}
          </p>
          <div style={{ borderTop: "2px dashed #000", margin: "10px 0" }} />
          {imprimindo.itens.map((i, k) => (
            <div key={k} style={{ margin: "10px 0" }}>
              <div style={{ fontSize: papel === 58 ? 20 : 26, fontWeight: 900, lineHeight: 1.2 }}>
                {i.quantidade}x {i.nome}
              </div>
              {i.cliente && <div style={{ fontSize: 18, fontWeight: 800, marginTop: 2 }}>p/ {i.cliente}</div>}
              {i.observacao && <div style={{ fontSize: 18, fontWeight: 700, marginTop: 2 }}>&gt;&gt; {i.observacao}</div>}
            </div>
          ))}
          {imprimindo.observacao && <p style={{ fontSize: 18, fontWeight: 700, marginTop: 8 }}>OBS: {imprimindo.observacao}</p>}
          <div style={{ borderTop: "2px dashed #000", margin: "10px 0" }} />
          <p style={{ textAlign: "center", fontSize: 13 }}>{imprimindo.itens.reduce((s, i) => s + i.quantidade, 0)} item(ns)</p>
          {/* espaço em branco no fim: o papel não sai curto demais e o corte não pega o texto */}
          <div style={{ height: "12mm" }} />
        </div>
      )}
    </main>
  );
}

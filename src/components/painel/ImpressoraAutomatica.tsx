"use client";
// Impressora térmica: roda em qualquer tela do painel (Salão, Cozinha, Caixa...).
// Se este aparelho está com "Imprimir automático" ligado, pega a fila no servidor e imprime:
// pedidos das mesas, fichas do caixa e notinhas de conta. O banco entrega cada coisa a um
// aparelho só, então não sai em dobro mesmo com duas janelas abertas.
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

type Item = { nome: string; quantidade: number; observacao: string | null; cliente?: string | null };
export type PedidoJob = { tipo?: undefined; id?: string; area?: string; mesa: string; criado_em: string; garcom: string | null; observacao: string | null; itens: Item[] };
type FichaJob = { tipo: "ficha"; codigo: string; nome: string; criado_em: string; qr: string; n: number; de: number };
type ContaJob = {
  tipo: "conta"; estabelecimento: string; mesa: string; cliente: string | null;
  itens: { nome: string; quantidade: number; valor: number }[]; total: number; pago: number; falta: number; quando: string;
};
export type Job = PedidoJob | FichaJob | ContaJob;

export const LIGADA = "cozinha_autoprint";
export const PAPEL = "cozinha_papel";
/** Área da cozinha deste aparelho (ex.: Espetos). Vazio = imprime tudo. */
export const AREA = "cozinha_area";
/** Com área: este aparelho também imprime as fichas do caixa e as notinhas de conta. */
export const EXTRAS = "cozinha_extras";
/** Outras telas pedem impressão (reimprimir, teste) disparando este evento com o Job. */
export const EVENTO_IMPRIMIR = "qz:imprimir";
/** Ligou/desligou a impressão automática ou trocou o papel. */
export const EVENTO_CONFIG = "qz:impressora";
/** Avisa que saiu um papel (detail: hora). */
export const EVENTO_IMPRESSO = "qz:impresso";

function ler(k: string) {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
}
const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export function ImpressoraAutomatica({ nomeEstabelecimento }: { nomeEstabelecimento: string }) {
  const [ligada, setLigada] = useState(false);
  const [area, setArea] = useState("");
  const [extras, setExtras] = useState(true);
  const [papel, setPapel] = useState<58 | 80>(80);
  const [imprimindo, setImprimindo] = useState<Job | null>(null);
  const fila = useRef<Job[]>([]);
  // pedidos já impressos que ainda falta avisar ao servidor (se a internet cair, avisa no próximo ciclo)
  const aConfirmar = useRef<string[]>([]);
  const confirmarLigado = useRef(false);
  const areaRef = useRef("");
  const [falhas, setFalhas] = useState(0);

  const avisarImpressos = useCallback(async () => {
    if (!aConfirmar.current.length) return;
    const ids = aConfirmar.current.splice(0, 50);
    try {
      const r = await fetch("/api/app/impressora/confirmar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pedidos: ids, area: areaRef.current || null }),
      });
      if (!r.ok && r.status >= 500) throw new Error("falhou");
    } catch {
      aConfirmar.current.unshift(...ids);
    }
  }, []);

  useEffect(() => {
    // atalho do computador pode abrir já com a área: ...?area=Espetos (um atalho por impressora)
    try {
      const q = new URLSearchParams(window.location.search);
      const a = q.get("area");
      if (a !== null) {
        localStorage.setItem(AREA, a.trim().slice(0, 20));
        if (q.get("extras") !== null) localStorage.setItem(EXTRAS, q.get("extras") === "1" ? "1" : "0");
        if (q.get("imprimir") === "1") localStorage.setItem(LIGADA, "1");
      }
    } catch {}
    const config = () => {
      setLigada(ler(LIGADA) === "1");
      setArea(ler(AREA) ?? "");
      setExtras(ler(EXTRAS) !== "0");
      setPapel(ler(PAPEL) === "58" ? 58 : 80);
    };
    config();
    window.addEventListener(EVENTO_CONFIG, config);
    window.addEventListener("storage", config);
    return () => {
      window.removeEventListener(EVENTO_CONFIG, config);
      window.removeEventListener("storage", config);
    };
  }, []);

  // um papel por vez
  const imprimirProximo = useCallback(() => {
    const p = fila.current.shift();
    if (p) setImprimindo(p);
  }, []);
  useEffect(() => {
    if (!imprimindo) return;
    const t = setTimeout(() => {
      window.print();
      window.dispatchEvent(new CustomEvent(EVENTO_IMPRESSO, { detail: new Date().toISOString() }));
      // saiu para a impressora: avisa o servidor (senão o pedido volta para a fila em 1 minuto)
      if (!imprimindo.tipo && imprimindo.id && confirmarLigado.current) {
        aConfirmar.current.push(imprimindo.id);
        void avisarImpressos();
      }
      setImprimindo(null);
      setTimeout(imprimirProximo, 300);
    }, 150);
    return () => clearTimeout(t);
  }, [imprimindo, imprimirProximo, avisarImpressos]);
  const imprimir = useCallback((j: Job) => {
    fila.current.push(j);
    setImprimindo((atual) => atual ?? fila.current.shift() ?? null);
  }, []);

  useEffect(() => {
    const h = (e: Event) => {
      const j = (e as CustomEvent<Job>).detail;
      if (j) imprimir(j);
    };
    window.addEventListener(EVENTO_IMPRIMIR, h);
    return () => window.removeEventListener(EVENTO_IMPRIMIR, h);
  }, [imprimir]);

  // fila do servidor
  useEffect(() => {
    if (!ligada) return;
    let ocupado = false;
    const buscar = async () => {
      // janela minimizada: o Chrome segura a impressão; deixa na fila até ela voltar
      if (ocupado || document.visibilityState !== "visible") return;
      ocupado = true;
      try {
        // a janela que está sendo usada pega na hora; as outras esperam um pouco
        const atraso = document.hasFocus() ? 0 : 8;
        const q = area ? `&area=${encodeURIComponent(area)}&extras=${extras ? 1 : 0}` : "";
        areaRef.current = area;
        await avisarImpressos();
        const r = await fetch(`/api/app/impressora?atraso=${atraso}${q}&confirmar=1`, { method: "POST", cache: "no-store" });
        if (!r.ok) {
          // erro do servidor ou login caiu: mostra o aviso na tela em vez de ficar parado calado
          setFalhas((f) => f + 1);
          return;
        }
        setFalhas(0);
        const { pedidos, vendas, notas, confirmar } = (await r.json()) as {
          pedidos: PedidoJob[];
          vendas: { criado_em: string; fichas: { codigo: string; nome: string }[] }[];
          notas: ContaJob[];
          confirmar?: boolean;
        };
        confirmarLigado.current = !!confirmar;
        pedidos.forEach((p) => imprimir({ id: p.id, area: p.area, mesa: p.mesa, criado_em: p.criado_em, garcom: p.garcom, observacao: p.observacao, itens: p.itens }));
        if (vendas.length) {
          const QRCode = (await import("qrcode")).default;
          for (const v of vendas)
            for (const [k, f] of v.fichas.entries())
              imprimir({ tipo: "ficha", codigo: f.codigo, nome: f.nome, criado_em: v.criado_em, qr: await QRCode.toDataURL(f.codigo, { margin: 0, width: 220 }), n: k + 1, de: v.fichas.length });
        }
        notas.filter((n) => n?.tipo === "conta").forEach(imprimir);
      } catch {
        // sem internet: continua na fila do banco, tenta no próximo ciclo (e avisa na tela)
        setFalhas((f) => f + 1);
      } finally {
        ocupado = false;
      }
    };
    buscar();
    const t = setInterval(buscar, 4000);
    const vis = () => document.visibilityState === "visible" && buscar();
    document.addEventListener("visibilitychange", vis);
    window.addEventListener("focus", vis);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", vis);
      window.removeEventListener("focus", vis);
    };
  }, [ligada, area, extras, imprimir, avisarImpressos]);

  // 3 tentativas seguidas sem resposta (uns 12 s): aviso grande na tela deste computador
  const aviso =
    ligada && falhas >= 3 ? (
      <div role="alert" className="fixed inset-x-0 top-0 z-[80] bg-estado-vermelho px-4 py-3 text-center text-sm font-bold text-white shadow-lg">
        Impressora sem ligação com o sistema. Confira a internet deste computador. Os pedidos ficam guardados e saem quando voltar.
      </div>
    ) : null;

  if (!imprimindo) return aviso;
  const largura = papel === 58 ? "46mm" : "68mm";
  const pagina = <style>{`@media print { @page { size: ${papel}mm auto; margin: 2mm; } }`}</style>;
  const j = imprimindo;
  let ticket: React.ReactNode;

  if (j.tipo === "ficha") {
    ticket = (
      <div className="ticket" style={{ width: largura, padding: "2mm 3mm 0 3mm", boxSizing: "content-box", textAlign: "center" }}>
        {pagina}
        <p style={{ fontWeight: 700, fontSize: 14 }}>{nomeEstabelecimento}</p>
        <p style={{ fontSize: 13, fontWeight: 700 }}>FICHA · vale 1 item{j.de > 1 ? ` · ${j.n}/${j.de}` : ""}</p>
        <p style={{ fontSize: papel === 58 ? 22 : 28, fontWeight: 900, margin: "8px 0", lineHeight: 1.15 }}>{j.nome}</p>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={j.qr} alt="" style={{ width: "30mm", height: "30mm", margin: "0 auto", display: "block" }} />
        <p style={{ fontSize: 24, fontWeight: 900, letterSpacing: 4, marginTop: 6 }}>{j.codigo}</p>
        <p style={{ fontSize: 13 }}>{new Date(j.criado_em).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</p>
        <div style={{ height: "10mm" }} />
      </div>
    );
  } else if (j.tipo === "conta") {
    ticket = (
      <div className="ticket" style={{ width: largura, padding: "2mm 3mm 0 3mm", boxSizing: "content-box" }}>
        {pagina}
        <p style={{ textAlign: "center", fontWeight: 800, fontSize: 15 }}>{j.estabelecimento}</p>
        <p style={{ textAlign: "center", fontSize: 13 }}>CONTA · NÃO É DOCUMENTO FISCAL</p>
        <p style={{ textAlign: "center", fontSize: 20, fontWeight: 900, margin: "6px 0 2px" }}>{j.mesa}{j.cliente ? ` · ${j.cliente}` : ""}</p>
        <p style={{ textAlign: "center", fontSize: 13 }}>{new Date(j.quando).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</p>
        <div style={{ borderTop: "2px dashed #000", margin: "8px 0" }} />
        {j.itens.map((i, k) => (
          // itens grandes e em negrito (pedido do dono): fácil de ler na hora de cobrar
          <div key={k} style={{ display: "flex", gap: 6, fontSize: papel === 58 ? 17 : 20, fontWeight: 800, lineHeight: 1.25, margin: "6px 0" }}>
            <span style={{ fontWeight: 900 }}>{i.quantidade}x</span>
            <span style={{ flex: 1 }}>{i.nome}</span>
            <span style={{ whiteSpace: "nowrap" }}>{brl(i.valor)}</span>
          </div>
        ))}
        <div style={{ borderTop: "2px dashed #000", margin: "8px 0" }} />
        <div style={{ display: "flex", fontSize: 20, fontWeight: 900 }}><span style={{ flex: 1 }}>TOTAL</span><span>{brl(j.total)}</span></div>
        {j.pago > 0 && (
          <>
            <div style={{ display: "flex", fontSize: 15 }}><span style={{ flex: 1 }}>Já pago</span><span>{brl(j.pago)}</span></div>
            <div style={{ display: "flex", fontSize: 17, fontWeight: 800 }}><span style={{ flex: 1 }}>Falta pagar</span><span>{brl(j.falta)}</span></div>
          </>
        )}
        <p style={{ textAlign: "center", fontSize: 13, marginTop: 10 }}>Obrigado pela preferência!</p>
        <div style={{ height: "12mm" }} />
      </div>
    );
  } else {
    ticket = (
      <div className="ticket" style={{ width: largura, padding: "2mm 3mm 0 3mm", minHeight: "75mm", boxSizing: "content-box" }}>
        {pagina}
        <p style={{ textAlign: "center", fontWeight: 700, fontSize: 14 }}>{nomeEstabelecimento}{j.area ? ` · ${j.area.toUpperCase()}` : ""}</p>
        <p style={{ textAlign: "center", fontSize: papel === 58 ? 30 : 40, fontWeight: 900, margin: "8px 0 4px", lineHeight: 1.1 }}>{j.mesa}</p>
        <p style={{ textAlign: "center", fontSize: 15, fontWeight: 700 }}>
          {new Date(j.criado_em).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}
          {j.garcom ? ` · ${j.garcom}` : ""}
        </p>
        <div style={{ borderTop: "2px dashed #000", margin: "10px 0" }} />
        {j.itens.map((i, k) => (
          <div key={k} style={{ margin: "10px 0" }}>
            <div style={{ fontSize: papel === 58 ? 20 : 26, fontWeight: 900, lineHeight: 1.2 }}>{i.quantidade}x {i.nome}</div>
            {i.cliente && <div style={{ fontSize: 18, fontWeight: 800, marginTop: 2 }}>p/ {i.cliente}</div>}
            {i.observacao && <div style={{ fontSize: 18, fontWeight: 700, marginTop: 2 }}>&gt;&gt; {i.observacao}</div>}
          </div>
        ))}
        {j.observacao && <p style={{ fontSize: 18, fontWeight: 700, marginTop: 8 }}>OBS: {j.observacao}</p>}
        <div style={{ borderTop: "2px dashed #000", margin: "10px 0" }} />
        <p style={{ textAlign: "center", fontSize: 13 }}>{j.itens.reduce((s, i) => s + i.quantidade, 0)} item(ns)</p>
        {/* espaço no fim: o corte não pega o texto */}
        <div style={{ height: "12mm" }} />
      </div>
    );
  }
  // direto no <body>: na impressão o resto da página some (sem papel em branco)
  return (
    <>
      {aviso}
      {createPortal(ticket, document.body)}
    </>
  );
}

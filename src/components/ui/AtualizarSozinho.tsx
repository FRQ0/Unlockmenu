"use client";
// Quando sai uma versão nova do sistema, a página percebe e se recarrega sozinha
// (espera a pessoa parar de digitar ou fechar a janela aberta).
import { useEffect, useState } from "react";
import { podeRecarregarPara, registrarInteracao, telaOcupada } from "@/lib/atualizacao";

const MINHA = process.env.NEXT_PUBLIC_VERSAO ?? "dev";
const CHAVE = "um_recarregou_para";
const EVENTOS = ["pointerdown", "keydown", "touchstart", "input", "wheel"] as const;

export function AtualizarSozinho() {
  const [aviso, setAviso] = useState(false);

  useEffect(() => {
    if (MINHA === "dev") return;
    let parado = false;
    let nova: string | null = null;
    let espera: ReturnType<typeof setTimeout> | null = null;

    const marcar = () => registrarInteracao();
    EVENTOS.forEach((e) => window.addEventListener(e, marcar, { passive: true, capture: true }));

    function tentar() {
      if (parado || !nova) return;
      // celular no bolso (tela apagada): não recarrega escondido, senão o som do garçom desliga sem ninguém ver.
      // Recarrega quando a pessoa olhar a tela, e aí o aviso de "toque para ligar o som" aparece na hora.
      if (document.visibilityState !== "visible" || telaOcupada({ quietoMs: 15_000, contarFoco: true })) {
        espera = setTimeout(tentar, 5000);
        return;
      }
      setAviso(true);
      espera = setTimeout(() => {
        if (parado || !nova) return;
        if (telaOcupada({ quietoMs: 2500, contarFoco: true })) {
          setAviso(false);
          espera = setTimeout(tentar, 5000);
          return;
        }
        try {
          sessionStorage.setItem(CHAVE, JSON.stringify({ v: nova, t: Date.now() }));
        } catch {}
        window.location.reload();
      }, 2500);
    }

    async function checar() {
      if (parado || nova || !navigator.onLine) return;
      try {
        const r = await fetch(`/versao.json?t=${Date.now()}`, { cache: "no-store" });
        if (!r.ok) return;
        const { v } = (await r.json()) as { v?: unknown };
        if (typeof v !== "string" || !v || v === MINHA) return;
        let salvo: string | null = null;
        try {
          salvo = sessionStorage.getItem(CHAVE);
        } catch {}
        if (!podeRecarregarPara(v, salvo)) return;
        nova = v;
        tentar();
      } catch {
        /* sem internet: tenta de novo depois */
      }
    }

    const primeira = setTimeout(checar, 4000);
    const ciclo = setInterval(() => document.visibilityState === "visible" && checar(), 60_000);
    const vis = () => document.visibilityState === "visible" && checar();
    const voltou = (e: PageTransitionEvent) => e.persisted && checar();
    document.addEventListener("visibilitychange", vis);
    window.addEventListener("online", vis);
    window.addEventListener("pageshow", voltou);
    return () => {
      parado = true;
      clearTimeout(primeira);
      clearInterval(ciclo);
      if (espera) clearTimeout(espera);
      EVENTOS.forEach((e) => window.removeEventListener(e, marcar, { capture: true }));
      document.removeEventListener("visibilitychange", vis);
      window.removeEventListener("online", vis);
      window.removeEventListener("pageshow", voltou);
    };
  }, []);

  if (!aviso) return null;
  return (
    <div
      role="status"
      style={{
        position: "fixed",
        left: "50%",
        bottom: "max(16px, env(safe-area-inset-bottom))",
        transform: "translateX(-50%)",
        zIndex: 2147483000,
        background: "#0E1116",
        color: "#F4EFE6",
        padding: "10px 16px",
        borderRadius: 999,
        fontSize: 14,
        fontWeight: 600,
        boxShadow: "0 6px 24px rgba(0,0,0,.25)",
        pointerEvents: "none",
        whiteSpace: "nowrap",
      }}
    >
      Sistema atualizado. Carregando a versão nova…
    </div>
  );
}

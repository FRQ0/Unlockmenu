"use client";
// Chamar garçom / pedir a conta pela mesa: envia, acompanha a cada 3 s e lembra o chamado
// aberto na sessão do celular (vale para a tela da mesa e para o cardápio da mesa).
import { useCallback, useEffect, useRef, useState } from "react";

export type TipoChamado = "garcom" | "conta";
export type EstadoChamado =
  | { fase: "livre" }
  | { fase: "enviando"; tipo: TipoChamado }
  | { fase: "aberto"; id: string; tipo: TipoChamado }
  | { fase: "a_caminho"; id: string; tipo: TipoChamado; garcom: string | null }
  | { fase: "atendido"; tipo: TipoChamado };

const chave = (token: string) => `chamado:${token}`;
function lerSalvo(token: string): { id: string; tipo: TipoChamado } | null {
  try {
    const v = sessionStorage.getItem(chave(token));
    return v ? JSON.parse(v) : null;
  } catch {
    return null;
  }
}
function salvar(token: string, v: { id: string; tipo: string } | null) {
  try {
    if (v) sessionStorage.setItem(chave(token), JSON.stringify(v));
    else sessionStorage.removeItem(chave(token));
  } catch {}
}

export function useChamado(slug: string, token: string, onContaAtendida?: () => void) {
  const [estado, setEstado] = useState<EstadoChamado>({ fase: "livre" });
  const [erro, setErro] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const aoAtender = useRef(onContaAtendida);
  aoAtender.current = onContaAtendida;

  const consultar = useCallback(
    async (id: string, tipo: TipoChamado) => {
      try {
        const r = await fetch(`/api/public/chamado?token=${token}&id=${id}`, { cache: "no-store" });
        if (r.status === 404) {
          salvar(token, null);
          setEstado({ fase: "livre" });
          return;
        }
        if (!r.ok) return;
        const s = (await r.json()) as { status: string; garcom: string | null };
        if (s.status === "aberto") setEstado({ fase: "aberto", id, tipo });
        else if (s.status === "a_caminho") setEstado({ fase: "a_caminho", id, tipo, garcom: s.garcom });
        else {
          salvar(token, null);
          if (s.status === "atendido") {
            setEstado({ fase: "atendido", tipo });
            if (tipo === "conta") aoAtender.current?.();
            timer.current = setTimeout(() => setEstado({ fase: "livre" }), 6000);
          } else setEstado({ fase: "livre" });
        }
      } catch {
        /* rede instável: tenta de novo no próximo ciclo */
      }
    },
    [token],
  );

  // retoma um chamado aberto (recarregou a página ou trocou de tela)
  useEffect(() => {
    const s = lerSalvo(token);
    if (s) {
      setEstado({ fase: "aberto", id: s.id, tipo: s.tipo });
      consultar(s.id, s.tipo);
    }
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [token, consultar]);

  // acompanha o chamado a cada 3 s (pausa com a tela apagada)
  useEffect(() => {
    if (estado.fase !== "aberto" && estado.fase !== "a_caminho") return;
    const { id, tipo } = estado;
    const iv = setInterval(() => {
      if (document.visibilityState === "visible") consultar(id, tipo);
    }, 3000);
    const vis = () => document.visibilityState === "visible" && consultar(id, tipo);
    document.addEventListener("visibilitychange", vis);
    return () => {
      clearInterval(iv);
      document.removeEventListener("visibilitychange", vis);
    };
  }, [estado, consultar]);

  async function chamar(tipo: TipoChamado) {
    setErro(null);
    setEstado({ fase: "enviando", tipo });
    try {
      let r: Response;
      try {
        r = await fetch("/api/public/chamado", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ slug, token, tipo }),
        });
      } catch {
        throw new Error("Sem internet agora. Confira o Wi-Fi ou os dados do celular e toque de novo.");
      }
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || "Não foi possível chamar agora.");
      salvar(token, { id: j.id, tipo: j.tipo });
      if ("vibrate" in navigator) navigator.vibrate?.(60);
      setEstado(j.status === "a_caminho" ? { fase: "a_caminho", id: j.id, tipo: j.tipo, garcom: null } : { fase: "aberto", id: j.id, tipo: j.tipo });
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível chamar agora.");
      setEstado({ fase: "livre" });
    }
  }

  async function cancelar() {
    if (estado.fase !== "aberto" && estado.fase !== "a_caminho") return;
    const id = estado.id;
    const antes = estado;
    setErro(null);
    setEstado({ fase: "livre" });
    salvar(token, null);
    const ok = await fetch("/api/public/chamado", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token, id }),
    }).then((r) => r.ok || r.status === 404).catch(() => false);
    if (!ok) {
      // sem internet: o chamado continua aberto para o garçom, então a tela também mostra aberto
      salvar(token, { id, tipo: antes.tipo });
      setEstado(antes);
      setErro("Sem internet: não deu para cancelar. O garçom ainda vê o chamado.");
    }
  }

  const ocupado = estado.fase !== "livre" && estado.fase !== "atendido";
  return { estado, erro, chamar, cancelar, ocupado };
}

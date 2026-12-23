"use client";
// Mostra os dados novos (pedidos, preços, equipe, mesas...) sem ninguém recarregar:
// tempo real onde o banco avisa e uma consulta leve de tempos em tempos.
import { startTransition, useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { telaOcupada } from "@/lib/atualizacao";
import { autenticarRealtime, realtimeClient } from "@/lib/supabase/browser";

const MIN_ENTRE = 10_000; // no máximo uma atualização a cada 10 s

type Props = { tenantId?: string; tempoReal?: boolean; intervaloMs?: number };

export function AtualizarDados({ tenantId, tempoReal = false, intervaloMs = 60_000 }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  // salão e cozinha já se atualizam sozinhos por conta própria
  const pular = /^\/app\/(garcom|cozinha)(\/|$)/.test(pathname ?? "");

  useEffect(() => {
    if (pular) return;
    let vivo = true;
    let pendente = false;
    let ultima = Date.now();
    let timer: ReturnType<typeof setTimeout> | null = null;

    const agendar = (ms: number) => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(atualizar, ms);
    };
    function atualizar() {
      if (!vivo) return;
      if (document.visibilityState !== "visible") {
        pendente = true;
        return;
      }
      const falta = MIN_ENTRE - (Date.now() - ultima);
      if (falta > 0) return agendar(falta);
      if (telaOcupada({ quietoMs: 2000, contarFoco: false })) {
        pendente = true;
        return agendar(3000);
      }
      pendente = false;
      ultima = Date.now();
      startTransition(() => router.refresh());
    }

    let sair = () => {};
    if (tempoReal && tenantId) {
      const sb = realtimeClient();
      const canal = sb.channel(`dados-${tenantId}-${Math.random().toString(36).slice(2, 8)}`);
      const aviso = () => agendar(800);
      (async () => {
        if (!(await autenticarRealtime().catch(() => null)) || !vivo) return;
        for (const t of ["orders", "sessions", "calls"]) {
          canal.on("postgres_changes", { event: "*", schema: "public", table: t, filter: `tenant_id=eq.${tenantId}` }, aviso);
        }
        canal.subscribe();
      })();
      const renovar = setInterval(() => autenticarRealtime().catch(() => null), 45 * 60_000);
      sair = () => {
        clearInterval(renovar);
        sb.removeChannel(canal);
      };
    }

    const ciclo = setInterval(() => {
      if (document.visibilityState === "visible" && Date.now() - ultima >= intervaloMs - 1000) atualizar();
    }, intervaloMs);
    const vis = () => {
      if (document.visibilityState === "visible" && (pendente || Date.now() - ultima > 15_000)) agendar(300);
    };
    document.addEventListener("visibilitychange", vis);
    window.addEventListener("online", vis);
    return () => {
      vivo = false;
      if (timer) clearTimeout(timer);
      clearInterval(ciclo);
      document.removeEventListener("visibilitychange", vis);
      window.removeEventListener("online", vis);
      sair();
    };
  }, [pular, tenantId, tempoReal, intervaloMs, router]);

  return null;
}

"use client";
// Aviso no salão e na cozinha: pedido que não saiu no papel, ou impressora da cozinha parada.
import { useEffect, useState } from "react";
import { Printer } from "lucide-react";

type Status = { usa: boolean; pendentes?: number; recentes?: number; parada_seg?: number };

export function AvisoImpressora() {
  const [s, setS] = useState<Status | null>(null);
  useEffect(() => {
    let vivo = true;
    const ver = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const r = await fetch("/api/app/impressora/status", { cache: "no-store" });
        if (r.ok && vivo) setS((await r.json()) as Status);
      } catch {
        /* sem internet: o aviso de internet da tela já fala disso */
      }
    };
    ver();
    const t = setInterval(ver, 30_000);
    document.addEventListener("visibilitychange", ver);
    return () => {
      vivo = false;
      clearInterval(t);
      document.removeEventListener("visibilitychange", ver);
    };
  }, []);

  if (!s?.usa) return null;
  const pendentes = s.pendentes ?? 0;
  const paradaMin = Math.floor((s.parada_seg ?? 0) / 60);
  const parada = (s.recentes ?? 0) > 0 && (s.parada_seg ?? 0) > 120;
  if (!pendentes && !parada) return null;
  return (
    <div role="alert" className="mx-auto mt-2 flex max-w-6xl items-start gap-2 rounded-xl bg-estado-vermelho px-4 py-3 text-sm font-bold text-white print:hidden">
      <Printer className="mt-0.5 h-4 w-4 shrink-0" />
      <p>
        {parada
          ? `A impressora da cozinha não responde há ${paradaMin} min. Confira se o computador da cozinha está ligado e com internet.`
          : ""}
        {parada && pendentes ? " " : ""}
        {pendentes ? `${pendentes === 1 ? "1 pedido ainda não saiu" : `${pendentes} pedidos ainda não saíram`} na impressora da cozinha. Avise a cozinha.` : ""}
      </p>
    </div>
  );
}

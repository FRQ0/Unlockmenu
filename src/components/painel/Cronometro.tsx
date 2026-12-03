"use client";
// Relógio de um item só: atualiza só este número a cada segundo, sem redesenhar a tela toda
// (importante em computador antigo).
import { memo, useEffect, useState } from "react";
import { cronometro } from "@/lib/format";

export const Cronometro = memo(function Cronometro({ desde, className }: { desde: string; className?: string }) {
  const [agora, setAgora] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setAgora(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  return <span className={className}>{cronometro(desde, agora)}</span>;
});

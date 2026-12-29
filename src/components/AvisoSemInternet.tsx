"use client";
// Faixa no topo quando o aparelho fica sem internet (mesa do cliente, delivery e painel).
import { useEffect, useState } from "react";
import { WifiOff } from "lucide-react";

export function AvisoSemInternet() {
  const [off, setOff] = useState(false);
  useEffect(() => {
    const ver = () => setOff(!navigator.onLine);
    ver();
    window.addEventListener("online", ver);
    window.addEventListener("offline", ver);
    return () => {
      window.removeEventListener("online", ver);
      window.removeEventListener("offline", ver);
    };
  }, []);
  if (!off) return null;
  return (
    <div role="status" className="sticky top-0 z-[70] flex items-center justify-center gap-2 bg-carvao px-4 py-2 text-center text-sm font-bold text-white print:hidden">
      <WifiOff className="h-4 w-4 shrink-0" /> Sem internet. Confira o Wi-Fi ou os dados do celular.
    </div>
  );
}

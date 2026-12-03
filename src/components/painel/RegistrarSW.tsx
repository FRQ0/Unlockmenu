"use client";
import { useEffect } from "react";
import { aplicarModoLeve, modoLeveAtual } from "@/lib/modoLeve";

export function RegistrarSW() {
  useEffect(() => {
    aplicarModoLeve(modoLeveAtual());
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {});
  }, []);
  return null;
}

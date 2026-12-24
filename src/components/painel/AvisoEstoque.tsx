"use client";
// Aviso discreto de estoque acabando (salão, cozinha e painel). Some com um toque até mudar a lista.
import { useEffect, useState } from "react";
import { PackageX, X } from "lucide-react";

type Item = { nome: string; unidade: string; saldo: number; minimo: number };
const fmt = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 3 });

export function AvisoEstoque() {
  const [itens, setItens] = useState<Item[]>([]);
  const [fechado, setFechado] = useState<string | null>(null);
  useEffect(() => {
    let vivo = true;
    const ler = () => {
      if (document.visibilityState !== "visible") return;
      fetch("/api/app/estoque/acabando", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : { itens: [] }))
        .then((j: { itens: Item[] }) => vivo && setItens(j.itens ?? []))
        .catch(() => {});
    };
    ler();
    const t = setInterval(ler, 60_000);
    return () => { vivo = false; clearInterval(t); };
  }, []);
  const chave = itens.map((i) => `${i.nome}:${i.saldo}`).join("|");
  if (!itens.length || fechado === chave) return null;
  return (
    <div role="status" className="mt-3 flex items-start gap-2 rounded-xl bg-estado-laranja/15 p-3 text-sm font-semibold text-estado-laranja">
      <PackageX className="mt-0.5 h-4 w-4 shrink-0" />
      <p className="flex-1">
        Acabando: {itens.slice(0, 6).map((i) => `${i.nome} (${fmt(i.saldo)} ${i.unidade})`).join(", ")}{itens.length > 6 ? ` e mais ${itens.length - 6}` : ""}
      </p>
      <button onClick={() => setFechado(chave)} className="-m-1 p-1" aria-label="Fechar aviso"><X className="h-4 w-4" /></button>
    </div>
  );
}

"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { modoLeveAtual, salvarModoLeve } from "@/lib/modoLeve";
import { BellRing, ChartColumn, ChefHat, Feather, FileText, LogOut, Package, Ticket, Menu, Settings, UtensilsCrossed, X } from "lucide-react";
import { LogoMarca } from "@/components/ui/Marca";
import { LOGO_FABINHO, ehFabinho } from "@/lib/marcaCasa";
import { tenantHas, type TenantPlano } from "@/lib/plans";
import type { Papel } from "@/lib/types";

type Props = {
  tenant: TenantPlano & { id: string; nome: string };
  papel: Papel;
  nome: string;
  outros: { id: string; nome: string }[];
};

export function PainelNav({ tenant, papel, nome, outros }: Props) {
  const path = usePathname();
  const router = useRouter();
  const [aberto, setAberto] = useState(false);
  const [leve, setLeve] = useState(false);
  useEffect(() => setLeve(modoLeveAtual()), []);
  const gere = papel === "dono" || papel === "gerente";
  // sistema sob medida: a Espetaria do Fabinho vê o logo e o nome dela no lugar da marca Queiroz Gestão
  const daCasa = ehFabinho(tenant.nome);

  const itens = [
    { href: "/app/garcom", nome: "Salão", icone: BellRing, mostra: papel !== "cozinha" || !tenantHas(tenant, "pedidos") },
    { href: "/app/cozinha", nome: "Cozinha", icone: ChefHat, mostra: tenantHas(tenant, "pedidos") && papel !== "garcom" },
    // uma entrada só para fichas: vender e validar ficam em abas na mesma tela
    { href: papel === "cozinha" ? "/app/fichas" : "/app/caixa", nome: "Fichas", icone: Ticket, mostra: tenantHas(tenant, "fichas"), tambem: ["/app/caixa", "/app/fichas"] },
    { href: "/app/dono", nome: "Painel do dono", icone: ChartColumn, mostra: gere && tenantHas(tenant, "painel_dono_basico") },
    { href: "/app/cardapio", nome: "Cardápio", icone: UtensilsCrossed, mostra: gere },
    { href: "/app/estoque", nome: "Estoque", icone: Package, mostra: gere },
    { href: "/app/notas", nome: "Notas fiscais", icone: FileText, mostra: papel === "dono" },
    // o que se mexe pouco (mesas, equipe, dados da casa) fica dentro de Ajustes
    { href: "/app/ajustes", nome: "Ajustes", icone: Settings, mostra: gere, tambem: ["/app/mesas", "/app/equipe", "/app/config"] },
  ].filter((i) => i.mostra);

  async function sair() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.replace("/login");
    router.refresh();
  }

  async function trocar(id: string) {
    await fetch("/api/app/tenant", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tenant_id: id }) });
    router.refresh();
  }

  const conteudo = (
    <>
      {daCasa ? (
        <div className="flex items-center gap-3 px-4 py-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={LOGO_FABINHO} alt="" width={48} height={48} className="h-12 w-12 shrink-0 rounded-full" />
          <p className="font-display text-sm font-extrabold leading-tight text-papel">{tenant.nome}</p>
        </div>
      ) : (
        <div className="px-5 py-5"><LogoMarca escuro size={28} /></div>
      )}
      <div className={`mx-3 rounded-2xl bg-white/5 p-3 ${daCasa && outros.length <= 1 ? "hidden" : ""}`}>
        <p className="truncate text-sm font-bold text-papel">{tenant.nome}</p>
        {outros.length > 1 && (
          <select
            aria-label="Trocar estabelecimento"
            value={tenant.id}
            onChange={(e) => trocar(e.target.value)}
            className="mt-2 w-full rounded-lg bg-white/10 px-2 py-1.5 text-xs text-papel"
          >
            {outros.map((o) => <option key={o.id} value={o.id} className="text-carvao">{o.nome}</option>)}
          </select>
        )}
      </div>
      <nav className="mt-4 flex-1 space-y-1 px-3">
        {itens.map((i) => {
          const on = path.startsWith(i.href) || ("tambem" in i && !!i.tambem?.some((h) => path.startsWith(h)));
          return (
            <Link
              key={i.href}
              href={i.href}
              prefetch={false}
              onClick={() => setAberto(false)}
              className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition ${on ? "bg-areia text-carvao" : "text-papel/75 hover:bg-white/5 hover:text-papel"}`}
            >
              <i.icone className="h-4 w-4" /> {i.nome}
            </Link>
          );
        })}
      </nav>
      <div className="border-t border-white/10 p-4">
        <p className="truncate text-sm font-semibold text-papel">{nome}</p>
        <p className="text-xs capitalize text-papel/60">{papel}</p>
        <label className="mt-3 flex cursor-pointer items-center gap-2 text-xs font-semibold text-papel/70">
          <input type="checkbox" checked={leve} onChange={(e) => { setLeve(e.target.checked); salvarModoLeve(e.target.checked); }} className="h-4 w-4 accent-areia" />
          <Feather className="h-3.5 w-3.5" /> Modo leve (computador lento)
        </label>
        <button onClick={sair} className="mt-3 flex items-center gap-2 text-xs font-semibold text-papel/70 hover:text-papel">
          <LogOut className="h-3.5 w-3.5" /> Sair
        </button>
      </div>
    </>
  );

  return (
    <>
      <header className="pt-seguro sticky top-0 z-30 flex items-center justify-between bg-menu px-4 pb-3 lg:hidden">
        {daCasa ? (
          <span className="flex items-center gap-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={LOGO_FABINHO} alt="" width={32} height={32} className="h-8 w-8 rounded-full" />
            <span className="font-display text-sm font-extrabold text-papel">Fabinho</span>
          </span>
        ) : (
          <LogoMarca escuro size={24} />
        )}
        <button onClick={() => setAberto(true)} className="rounded-lg p-2 text-papel" aria-label="Abrir menu"><Menu className="h-5 w-5" /></button>
      </header>
      {aberto && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button className="absolute inset-0 bg-black/40" onClick={() => setAberto(false)} aria-label="Fechar menu" />
          <aside className="pt-seguro pb-seguro relative flex h-full w-72 flex-col rolagem bg-menu">
            <button onClick={() => setAberto(false)} className="absolute right-3 top-4 p-2 text-papel" aria-label="Fechar"><X className="h-5 w-5" /></button>
            {conteudo}
          </aside>
        </div>
      )}
      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col bg-menu lg:flex">{conteudo}</aside>
    </>
  );
}

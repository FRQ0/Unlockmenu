"use client";
// Tela que abre ao encostar o celular na plaquinha da mesa (Espetaria e Assados do Fabinho).
// Abre já com o logo e as cores da casa, sem nada para configurar, e com botões grandes
// e poucos: o público é mais velho e o botão de chamar garçom fica sempre fixo embaixo.
import Link from "next/link";
import { useState } from "react";
import { BookOpen, ListChecks, Loader2, Receipt } from "lucide-react";
import { ContaNoCelular } from "./ContaNoCelular";
import { IconeInstagram } from "./TenantTema";
import { BarraGarcom } from "./BarraGarcom";
import { useChamado } from "./useChamado";

type Props = {
  tenant: { nome: string; slug: string; instagram: string | null };
  mesa: { nome: string; token: string };
};

export const LOGO_GRANDE_FABINHO = "/brand/fabinho-logo-400.webp";

export function MesaFabinho({ tenant, mesa }: Props) {
  const [verConta, setVerConta] = useState(false);
  const chamado = useChamado(tenant.slug, mesa.token);
  const { estado, chamar, ocupado } = chamado;

  return (
    <div data-casa="fabinho" className="min-h-dvh bg-[#FBF4EA] text-[#1F120C]">
      <header className="relative overflow-hidden bg-[#4E1A0F] px-5 pb-8 pt-[max(1.75rem,env(safe-area-inset-top))] text-center text-[#FBF4EA]">
        <div aria-hidden className="absolute inset-0 bg-[radial-gradient(circle_at_50%_42%,rgba(232,163,61,.38),transparent_62%)]" />
        <div className="relative mx-auto flex max-w-md flex-col items-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={LOGO_GRANDE_FABINHO}
            alt={tenant.nome}
            width={210}
            height={210}
            fetchPriority="high"
            className="h-[210px] w-[210px] rounded-full shadow-[0_12px_40px_rgba(0,0,0,.45)] ring-4 ring-[#E8A33D]"
          />
          <p className="mt-4 text-[22px] font-extrabold leading-tight">Seja bem-vindo!</p>
          <span className="mt-3 rounded-full bg-[#E8A33D] px-5 py-1.5 text-lg font-extrabold uppercase tracking-wide text-[#1F120C]">
            {mesa.nome}
          </span>
        </div>
      </header>
      <div aria-hidden className="h-2 bg-[#B3221A]" />

      <main className="mx-auto max-w-md px-4 pb-48 pt-6">
        <Link
          href={`/${tenant.slug}/m/${mesa.token}/cardapio`}
          className="flex min-h-[80px] items-center justify-center gap-3 rounded-[24px] bg-[#4E1A0F] px-5 text-[24px] font-extrabold text-[#FBF4EA] shadow-suave transition active:scale-[.98]"
        >
          <BookOpen className="h-8 w-8" /> Ver o cardápio
        </Link>

        <div className="mt-3 grid grid-cols-2 gap-3">
          <button
            onClick={() => chamar("conta")}
            disabled={ocupado}
            className="flex min-h-[96px] flex-col items-center justify-center gap-2 rounded-[22px] bg-white px-3 text-lg font-extrabold shadow-suave transition active:scale-[.98] disabled:opacity-50"
          >
            {estado.fase === "enviando" && estado.tipo === "conta" ? <Loader2 className="h-7 w-7 animate-spin text-[#B3221A]" /> : <Receipt className="h-7 w-7 text-[#B3221A]" />}
            Pedir a conta
          </button>
          <button
            onClick={() => setVerConta(true)}
            className="flex min-h-[96px] flex-col items-center justify-center gap-2 rounded-[22px] bg-white px-3 text-lg font-extrabold shadow-suave transition active:scale-[.98]"
          >
            <ListChecks className="h-7 w-7 text-[#B3221A]" /> Ver minha conta
          </button>
        </div>

        <footer className="mt-10 flex flex-col items-center gap-2 text-center text-[#6B5148]">
          {tenant.instagram && (
            <a href={`https://instagram.com/${tenant.instagram}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-sm font-semibold">
              <IconeInstagram /> @{tenant.instagram}
            </a>
          )}
          <Link href={`/${tenant.slug}/privacidade`} className="text-[11px] underline">Privacidade</Link>
        </footer>
      </main>

      <BarraGarcom {...chamado} />
      {verConta && <ContaNoCelular slug={tenant.slug} token={mesa.token} onFechar={() => setVerConta(false)} />}
    </div>
  );
}

/** No cardápio da mesa: só a barra fixa de chamar garçom (o estado é o mesmo da tela da mesa). */
export function GarcomNoCardapio({ slug, token }: { slug: string; token: string }) {
  const chamado = useChamado(slug, token);
  return <BarraGarcom {...chamado} />;
}

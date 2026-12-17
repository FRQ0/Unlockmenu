import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, QrCode, Settings, Users } from "lucide-react";
import { PODE_GERIR, staffPage } from "@/lib/staff";

export const metadata: Metadata = { title: "Ajustes" };

// Ajustes: o que se mexe pouco (mesas, equipe, dados da casa) fica junto aqui, fora do menu do dia a dia.
export default async function AjustesPage() {
  const { membership } = await staffPage(PODE_GERIR);
  const itens = [
    { href: "/app/mesas", nome: "Mesas e QR", texto: "Criar mesas e imprimir os QR codes", icone: QrCode, mostra: true },
    { href: "/app/equipe", nome: "Equipe", texto: "Quem usa o sistema e o que cada um pode fazer", icone: Users, mostra: membership.papel === "dono" },
    { href: "/app/config", nome: "Estabelecimento", texto: "Nome, logo, horários, Pix e maquininha", icone: Settings, mostra: true },
  ].filter((i) => i.mostra);
  return (
    <main className="mx-auto max-w-2xl p-4 sm:p-6">
      <h1 className="font-display text-3xl font-extrabold">Ajustes</h1>
      <ul className="mt-4 space-y-2">
        {itens.map((i) => (
          <li key={i.href}>
            <Link href={i.href} prefetch={false} className="card flex items-center gap-3 p-4">
              <i.icone className="h-5 w-5" />
              <span className="flex-1">
                <span className="block font-bold">{i.nome}</span>
                <span className="block text-sm text-grafite">{i.texto}</span>
              </span>
              <ChevronRight className="h-5 w-5 text-grafite" />
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}

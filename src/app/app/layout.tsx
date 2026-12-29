import type { Metadata, Viewport } from "next";
import { staffPage } from "@/lib/staff";
import { tenantAtivo, tenantHas } from "@/lib/plans";
import { PainelNav } from "@/components/painel/PainelNav";
import { RegistrarSW } from "@/components/painel/RegistrarSW";
import { AtualizarDados } from "@/components/ui/AtualizarDados";
import { ImpressoraAutomatica } from "@/components/painel/ImpressoraAutomatica";
import { AvisoImpressora } from "@/components/painel/AvisoImpressora";
import { AvisoSemInternet } from "@/components/AvisoSemInternet";
import { casaDe, ehFabinho } from "@/lib/marcaCasa";

// marca da casa na aba e no ícone (staffPage usa cache: o banco é lido uma vez só por requisição)
async function nomeDaCasa() {
  try {
    return (await staffPage()).tenant.nome;
  } catch {
    return null;
  }
}

export async function generateMetadata(): Promise<Metadata> {
  const fabinho = ehFabinho(await nomeDaCasa());
  const marca = fabinho ? "Fabinho" : "Queiroz Gestão";
  return {
    title: { default: `Painel · ${marca}`, template: `%s · ${marca}` },
    manifest: "/manifest.webmanifest",
    robots: { index: false, follow: false },
    icons: fabinho
      ? { icon: "/brand/fabinho-32.png", apple: "/brand/fabinho-apple-touch-icon.png" }
      : { icon: "/brand/icon.svg", apple: "/brand/apple-touch-icon.png" },
    appleWebApp: { capable: true, title: "Fabinho", statusBarStyle: "default" },
  };
}

export async function generateViewport(): Promise<Viewport> {
  return { themeColor: ehFabinho(await nomeDaCasa()) ? "#3A1209" : "#0E1116" };
}

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { tenant, membership, memberships } = await staffPage();
  const ativo = tenantAtivo(tenant);
  const whats = process.env.NEXT_PUBLIC_WHATSAPP_VENDAS;

  return (
    <div className="min-h-dvh bg-papel lg:flex" data-casa={casaDe(tenant.nome)}>
      <RegistrarSW />
      {/* dados novos aparecem sozinhos (pedidos na hora; cardápio, equipe e ajustes em até 1 min) */}
      {ativo && <AtualizarDados tenantId={tenant.id} tempoReal />}
      {/* imprime pedidos/fichas/contas em qualquer tela, se este aparelho estiver com a impressão ligada */}
      {ativo && tenantHas(tenant, "pedidos") && ["dono", "gerente", "garcom", "cozinha"].includes(membership.papel) && <ImpressoraAutomatica nomeEstabelecimento={tenant.nome} />}
      <PainelNav
        tenant={{ id: tenant.id, nome: tenant.nome, plano: tenant.plano, status: tenant.status, trial_ends_at: tenant.trial_ends_at }}
        papel={membership.papel}
        nome={membership.nome}
        outros={memberships.map((m) => ({ id: m.tenant_id, nome: m.tenant_nome }))}
      />
      <div className="min-w-0 flex-1">
        <AvisoSemInternet />
        {ativo && tenantHas(tenant, "pedidos") && ["dono", "gerente", "garcom", "cozinha"].includes(membership.papel) && <AvisoImpressora />}
        {ativo ? (
          children
        ) : (
          <main className="flex min-h-[70dvh] items-center justify-center p-6">
            <div className="card max-w-md p-8 text-center">
              <h1 className="font-display text-3xl font-extrabold">Sistema pausado</h1>
              <p className="mt-3 text-grafite">Fale com o Flávio (Queiroz Gestão). Seus dados, mesas e cardápio continuam guardados.</p>
              {whats && (
                <a href={`https://wa.me/${whats}?text=${encodeURIComponent(`Olá! O sistema do ${tenant.nome} está pausado.`)}`} target="_blank" rel="noopener noreferrer" className="btn-primario mt-6">
                  Falar no WhatsApp
                </a>
              )}
            </div>
          </main>
        )}
      </div>
    </div>
  );
}

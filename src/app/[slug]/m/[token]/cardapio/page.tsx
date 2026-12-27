import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cardapioPublico, mesaPublica, tenantPublico } from "@/lib/public-data";
import { Indisponivel, TenantTema } from "@/components/cliente/TenantTema";
import { Cardapio } from "@/components/cliente/Cardapio";
import { AtualizarDados } from "@/components/ui/AtualizarDados";
import { GarcomNoCardapio } from "@/components/cliente/MesaFabinho";
import { ehFabinho } from "@/lib/marcaCasa";
import { mesaDaPrevia, temaDaCasa } from "@/lib/previaMesa";

type P = { params: Promise<{ slug: string; token: string }> };

export async function generateMetadata({ params }: P): Promise<Metadata> {
  const t = await tenantPublico((await params).slug);
  const icons = ehFabinho(t?.slug) ? { icon: "/brand/fabinho-32.png", apple: "/brand/fabinho-apple-touch-icon.png" } : t?.logo_url ? { icon: t.logo_url } : undefined;
  return { title: t ? `Cardápio · ${t.nome}` : "Cardápio", robots: { index: false }, icons };
}

export default async function CardapioMesaPage({ params }: P) {
  const { slug, token } = await params;
  const tenant = await tenantPublico(slug);
  if (!tenant) notFound();
  if (!tenant.ativo) return <Indisponivel nome={tenant.nome} />;
  const previa = mesaDaPrevia(token);
  const [mesa, { categorias, produtos }] = await Promise.all([previa ?? mesaPublica(tenant.id, token), cardapioPublico(tenant)]);
  if (!mesa) notFound();
  const fabinho = ehFabinho(tenant.slug);
  const conteudo = (
    <>
      <Cardapio
        tenant={{ nome: tenant.nome, slug: tenant.slug, logo_url: tenant.logo_url }}
        mesa={{ nome: mesa.nome, token: mesa.token }}
        categorias={categorias}
        produtos={produtos}
        comBarraFixa={fabinho}
      />
      {fabinho && <GarcomNoCardapio slug={tenant.slug} token={mesa.token} />}
      <AtualizarDados intervaloMs={120_000} />
    </>
  );
  return (
    <TenantTema tenant={fabinho ? temaDaCasa(tenant) : tenant}>
      {fabinho ? <div data-casa="fabinho" className="min-h-dvh">{conteudo}</div> : conteudo}
    </TenantTema>
  );
}

// Aviso de privacidade (LGPD) do estabelecimento: o que o sistema guarda de quem usa a mesa e o delivery.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { tenantPublico } from "@/lib/public-data";
import { TenantTema } from "@/components/cliente/TenantTema";

type P = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: P): Promise<Metadata> {
  const t = await tenantPublico((await params).slug);
  return { title: t ? `Privacidade · ${t.nome}` : "Privacidade", robots: { index: false } };
}

export default async function PrivacidadePage({ params }: P) {
  const tenant = await tenantPublico((await params).slug);
  if (!tenant) notFound();
  const whats = tenant.whatsapp ? (tenant.whatsapp.length <= 11 ? `55${tenant.whatsapp}` : tenant.whatsapp) : null;
  return (
    <TenantTema tenant={tenant}>
      <main className="mx-auto max-w-2xl px-5 py-8 text-sm leading-relaxed">
        <h1 className="text-2xl font-extrabold tracking-tight">Como {tenant.nome} cuida dos seus dados</h1>
        <p className="mt-3 text-grafite">Este aviso segue a Lei Geral de Proteção de Dados (Lei 13.709/2018).</p>

        <h2 className="mt-6 text-base font-bold">Na mesa</h2>
        <p className="mt-1">Para chamar o garçom, pedir a conta, ver o cardápio e acompanhar a conta, você não precisa dar nenhum dado pessoal. O garçom pode anotar só o seu primeiro nome no pedido, para dividir a conta.</p>

        <h2 className="mt-6 text-base font-bold">No delivery</h2>
        <p className="mt-1">Pedimos seu nome, seu telefone e, na entrega, o endereço. Usamos só para preparar, entregar e cobrar o pedido, e o telefone serve para o bar falar com você se faltar alguma informação. Esses dados ficam junto do pedido, nas contas do estabelecimento. Se quiser que apaguem, é só pedir (veja abaixo).</p>

        <h2 className="mt-6 text-base font-bold">O que mais fica guardado</h2>
        <p className="mt-1">Para proteger o sistema contra abuso, guardamos uma versão embaralhada do endereço de internet do aparelho (não dá para saber quem é a pessoa por ela) e contamos quantas vezes cada prato é visto. Não vendemos nem passamos seus dados para ninguém fazer propaganda.</p>

        <h2 className="mt-6 text-base font-bold">Quem cuida</h2>
        <p className="mt-1">{tenant.nome} decide como os dados são usados. O sistema é da Queiroz Gestão, que guarda os dados em servidores seguros só para fazer o sistema funcionar.</p>

        <h2 className="mt-6 text-base font-bold">Seus direitos</h2>
        <p className="mt-1">Você pode pedir para ver, corrigir ou apagar seus dados a qualquer momento{whats ? "" : ", falando com a equipe no estabelecimento"}.</p>
        {whats && (
          <a href={`https://wa.me/${whats}`} target="_blank" rel="noopener noreferrer" className="btn mt-3 inline-flex bg-marca text-marca-texto">Falar com {tenant.nome} no WhatsApp</a>
        )}

        <p className="mt-8"><Link href={`/${tenant.slug}`} className="font-semibold text-grafite underline">Voltar</Link></p>
      </main>
    </TenantTema>
  );
}

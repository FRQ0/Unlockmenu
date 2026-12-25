import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { LoginForm } from "./LoginForm";
import { LogoMarca } from "@/components/ui/Marca";
import { LOGO_FABINHO, casaDe, ehFabinho } from "@/lib/marcaCasa";
import { temSessaoDaEquipe } from "@/lib/staff";
import { caminhoInterno } from "@/lib/schemas";
import { CASA_COOKIE, CASA_PADRAO, ehAndroid, escolherCasa, navegadorDeApp } from "@/lib/pinEquipe";

// sistema sob medida: a entrada mostra a casa (a padrão é a Espetaria do Fabinho)
export async function generateMetadata({ searchParams }: { searchParams: Promise<{ casa?: string }> }): Promise<Metadata> {
  const { casa } = await searchParams;
  const slug = escolherCasa(casa, (await cookies()).get(CASA_COOKIE)?.value, CASA_PADRAO);
  return ehFabinho(slug)
    ? { title: "Entrar · Espetaria e Assados do Fabinho", robots: { index: false }, icons: { icon: "/brand/fabinho-32.png", apple: "/brand/fabinho-apple-touch-icon.png" } }
    : { title: "Entrar · Queiroz Gestão", robots: { index: false }, icons: { icon: "/brand/icon.svg", apple: "/brand/apple-touch-icon.png" } };
}

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; casa?: string }> }) {
  const { next, casa } = await searchParams;
  // já entrou neste celular antes: vai direto, sem pedir nada
  if (await temSessaoDaEquipe()) redirect(caminhoInterno(next));

  const h = await headers();
  const nonce = h.get("x-nonce") ?? undefined;
  const ua = h.get("user-agent");
  const lembrada = (await cookies()).get(CASA_COOKIE)?.value;
  const slug = escolherCasa(casa, lembrada, CASA_PADRAO);
  const app = navegadorDeApp(ua);
  const host = h.get("host") ?? "";
  const fabinho = ehFabinho(slug);

  return (
    <main className="flex min-h-dvh items-center justify-center px-4 py-10" data-casa={casaDe(slug)}>
      <div className="w-full max-w-sm">
        {fabinho ? (
          <div className="mb-6 flex flex-col items-center text-center">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={LOGO_FABINHO} alt="" width={112} height={112} className="h-28 w-28 rounded-full shadow-suave" fetchPriority="high" />
            <p className="mt-3 font-display text-xl font-extrabold leading-tight">Espetaria e Assados<br />do Fabinho</p>
          </div>
        ) : (
          <div className="mb-8 flex justify-center"><LogoMarca size={48} /></div>
        )}
        {app && (
          <div role="note" className="mb-4 rounded-xl bg-estado-laranja/15 p-3 text-sm">
            <p className="font-semibold">Você abriu pelo {app}.</p>
            <p className="mt-1 text-grafite">Por aqui o celular esquece o login. Abra no {ehAndroid(ua) ? "Chrome" : "Safari"} para entrar uma vez só.</p>
            {ehAndroid(ua) && host && (
              <a href={`intent://${host}/login#Intent;scheme=https;package=com.android.chrome;end`} className="btn-escuro mt-2 w-full py-2 text-sm">Abrir no Chrome</a>
            )}
          </div>
        )}
        <LoginForm nonce={nonce} next={next} slug={slug} siteKey={process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || ""} />
        <p className="mt-6 text-center text-xs text-grafite">Acesso só para a equipe da Espetaria do Fabinho.</p>
        {fabinho && <p className="mt-2 text-center text-[11px] text-grafite/80">Sistema feito sob medida por Queiroz Gestão</p>}
      </div>
    </main>
  );
}

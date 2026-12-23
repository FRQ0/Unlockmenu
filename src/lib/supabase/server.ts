// Cliente do usuário logado (anon key + sessão em cookie). O RLS se aplica.
// Cookies httpOnly + secure + SameSite=Lax: o JavaScript da página não lê o refresh token.
import "server-only";
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { cookies } from "next/headers";
import { serverEnv } from "../env";
import { SESSAO_MAX_AGE } from "../pinEquipe";

export const COOKIE_OPTIONS: CookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax",
  path: "/",
};

export async function serverClient() {
  const store = await cookies();
  return createServerClient(serverEnv.supabaseUrl, serverEnv.anonKey, {
    // garçom entra uma vez e continua logado, também abrindo pelo link no navegador
    cookieOptions: { ...COOKIE_OPTIONS, maxAge: SESSAO_MAX_AGE },
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try {
          list.forEach(({ name, value, options }) => store.set(name, value, { maxAge: SESSAO_MAX_AGE, ...options, ...COOKIE_OPTIONS }));
        } catch {
          // chamado de um Server Component: o middleware renova os cookies
        }
      },
    },
  });
}

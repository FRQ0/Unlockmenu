// Login por PIN (cada garçom tem o seu). PIN curto exige limite de tentativas ERRADAS:
// 10 por IP a cada 15 min, e 30 por estabelecimento a cada 15 min (100 por dia).
// O limite da casa não vale para aparelho que já entrou antes (marca assinada): assim ninguém de fora
// consegue travar a equipe digitando PIN errado de propósito. Depois de entrar, a sessão fica guardada por 400 dias.
import { assertSameOrigin, handle, HttpError, json, readJson } from "@/lib/http";
import { loginPin } from "@/lib/schemas";
import { assinaturaAparelho, clientIp, hashIp, limiteEstourado, rateLimit, requireRateLimit, verificarTurnstile } from "@/lib/security";
import { adminClient } from "@/lib/supabase/admin";
import { serverClient } from "@/lib/supabase/server";
import { cookies } from "next/headers";
import { CASA_COOKIE, papelConfere } from "@/lib/pinEquipe";

const APARELHO_COOKIE = "um_aparelho";
const MUITAS = "Muitas tentativas. Aguarde alguns minutos.";

export const POST = handle(async (req) => {
  assertSameOrigin(req);
  const body = loginPin.parse(await readJson(req, 4096));
  const ip = await clientIp();
  const ipH = hashIp(ip);
  const store = await cookies();
  const conhecido = store.get(APARELHO_COOKIE)?.value === assinaturaAparelho(body.slug);
  // contra robô mandando muito rápido (conta tudo, certo ou errado)
  await requireRateLimit(`pin:ip:${ipH}`, 40, 900);
  if (await limiteEstourado(`pin:erro:ip:${ipH}`, 10, 900)) throw new HttpError(429, MUITAS);
  if (!conhecido && ((await limiteEstourado(`pin:erro:slug:${body.slug}`, 30, 900)) || (await limiteEstourado(`pin:erro:slug:dia:${body.slug}`, 100, 86400))))
    throw new HttpError(429, MUITAS);
  if (!(await verificarTurnstile(body.turnstile, ip))) throw new HttpError(400, "Confirme que você não é um robô.");

  const errou = async () => {
    await Promise.all([
      rateLimit(`pin:erro:ip:${ipH}`, 10, 900),
      rateLimit(`pin:erro:slug:${body.slug}`, 30, 900),
      rateLimit(`pin:erro:slug:dia:${body.slug}`, 100, 86400),
    ]);
    return new HttpError(401, "PIN inválido.");
  };

  const admin = adminClient();
  const { data: userId } = await admin.rpc("conferir_pin", { p_slug: body.slug, p_pin: body.pin });
  if (!userId) throw await errou();
  // o PIN tem que ser de alguém da função escolhida (Gerente, Garçom ou Cozinha)
  const { data: casa } = await admin.from("tenants").select("id").eq("slug", body.slug).maybeSingle();
  const { data: m } = casa
    ? await admin.from("memberships").select("papel").eq("tenant_id", casa.id).eq("user_id", userId as string).eq("ativo", true).maybeSingle()
    : { data: null };
  if (!m || !papelConfere(body.papel, m.papel as string)) throw await errou();

  const { data: u } = await admin.auth.admin.getUserById(userId as string);
  const email = u?.user?.email;
  if (!email) throw new HttpError(401, "PIN inválido.");
  const { data: link, error } = await admin.auth.admin.generateLink({ type: "magiclink", email });
  if (error || !link?.properties?.hashed_token) throw new HttpError(500, "Não foi possível entrar agora.");

  const supabase = await serverClient();
  const { error: e2 } = await supabase.auth.verifyOtp({ type: "magiclink", token_hash: link.properties.hashed_token });
  if (e2) throw new HttpError(500, "Não foi possível entrar agora.");
  // lembra a casa neste celular: na próxima vez é só digitar o PIN
  const opc = { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax" as const, path: "/", maxAge: 400 * 24 * 60 * 60 };
  store.set(CASA_COOKIE, body.slug, opc);
  // aparelho conhecido: o limite da casa não trava ele se alguém de fora errar PIN de propósito
  store.set(APARELHO_COOKIE, assinaturaAparelho(body.slug), opc);
  return json({ ok: true, next: "/app" });
});

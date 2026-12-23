// Login por PIN (cada garçom tem o seu). PIN curto exige limite de tentativas:
// 10 por IP (o Wi-Fi do bar é um IP só para todos) e 30 por estabelecimento a cada 15 min,
// mais 100 por dia por estabelecimento e o Turnstile (se configurado). Depois de entrar, a sessão fica guardada por 400 dias.
import { assertSameOrigin, handle, HttpError, json, readJson } from "@/lib/http";
import { loginPin } from "@/lib/schemas";
import { clientIp, hashIp, requireRateLimit, verificarTurnstile } from "@/lib/security";
import { adminClient } from "@/lib/supabase/admin";
import { serverClient } from "@/lib/supabase/server";
import { cookies } from "next/headers";
import { CASA_COOKIE, papelConfere } from "@/lib/pinEquipe";

export const POST = handle(async (req) => {
  assertSameOrigin(req);
  const body = loginPin.parse(await readJson(req, 4096));
  const ip = await clientIp();
  await requireRateLimit(`pin:ip:${hashIp(ip)}`, 10, 900);
  await requireRateLimit(`pin:slug:${body.slug}`, 30, 900);
  // teto por dia: garçom entra uma vez só, então 100 tentativas no dia sobram
  await requireRateLimit(`pin:slug:dia:${body.slug}`, 100, 86400);
  if (!(await verificarTurnstile(body.turnstile, ip))) throw new HttpError(400, "Confirme que você não é um robô.");

  const admin = adminClient();
  const { data: userId } = await admin.rpc("conferir_pin", { p_slug: body.slug, p_pin: body.pin });
  if (!userId) throw new HttpError(401, "PIN inválido.");
  if (body.papel) {
    // o PIN tem que ser de alguém da função escolhida (Gerente, Garçom ou Cozinha)
    const { data: casa } = await admin.from("tenants").select("id").eq("slug", body.slug).maybeSingle();
    const { data: m } = casa
      ? await admin.from("memberships").select("papel").eq("tenant_id", casa.id).eq("user_id", userId as string).eq("ativo", true).maybeSingle()
      : { data: null };
    if (!m || !papelConfere(body.papel, m.papel as string)) throw new HttpError(401, "PIN inválido.");
  }

  const { data: u } = await admin.auth.admin.getUserById(userId as string);
  const email = u?.user?.email;
  if (!email) throw new HttpError(401, "PIN inválido.");
  const { data: link, error } = await admin.auth.admin.generateLink({ type: "magiclink", email });
  if (error || !link?.properties?.hashed_token) throw new HttpError(500, "Não foi possível entrar agora.");

  const supabase = await serverClient();
  const { error: e2 } = await supabase.auth.verifyOtp({ type: "magiclink", token_hash: link.properties.hashed_token });
  if (e2) throw new HttpError(500, "Não foi possível entrar agora.");
  // lembra a casa neste celular: na próxima vez é só digitar o PIN
  (await cookies()).set(CASA_COOKIE, body.slug, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 400 * 24 * 60 * 60 });
  return json({ ok: true, next: "/app" });
});

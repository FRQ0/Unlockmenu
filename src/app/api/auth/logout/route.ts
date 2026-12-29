import { assertSameOrigin, handle, json } from "@/lib/http";
import { serverClient } from "@/lib/supabase/server";

export const POST = handle(async (req) => {
  assertSameOrigin(req);
  const supabase = await serverClient();
  // só este aparelho: sair no celular não derruba o computador da cozinha logado na mesma conta
  await supabase.auth.signOut({ scope: "local" });
  return json({ ok: true });
});

// Dono cadastra funcionário (garçom, gerente, cozinha). O jeito simples é só nome + PIN:
// o sistema cria por baixo um acesso com e-mail interno e senha aleatória, que ninguém
// precisa saber. Quem quiser pode ter também e-mail e senha.
import { randomBytes, randomUUID } from "node:crypto";
import { fromDbError, HttpError, json, readJson } from "@/lib/http";
import { staffRoute } from "@/lib/route";
import { funcionarioCriar } from "@/lib/schemas";
import { adminClient } from "@/lib/supabase/admin";
import { requireFeature, tenantAtivo } from "@/lib/plans";
import { requireRateLimit } from "@/lib/security";
import { emailInterno } from "@/lib/pinEquipe";

export const POST = staffRoute(["dono"], async ({ tenant, user }, req) => {
  if (!tenantAtivo(tenant)) throw new HttpError(403, "Período de teste encerrado ou conta suspensa. Fale com a gente.");
  const body = funcionarioCriar.parse(await readJson(req));
  if (body.setores?.length) requireFeature(tenant, "painel_garcom_setores");
  await requireRateLimit(`equipe:${user.id}`, 30, 3600);

  const admin = adminClient();
  if (body.pin) {
    const { data: usado } = await admin.rpc("conferir_pin", { p_slug: tenant.slug, p_pin: body.pin });
    if (usado) throw new HttpError(409, "Este PIN já é usado por outra pessoa da equipe. Escolha outro.");
  }

  const { data: criado, error } = await admin.auth.admin.createUser({
    email: body.email ?? emailInterno(randomUUID()),
    password: body.senha ?? randomBytes(24).toString("base64url"),
    email_confirm: true,
    user_metadata: { nome: body.nome, ...(body.email ? {} : { so_pin: true }) },
  });
  if (error || !criado.user) {
    if (error?.message?.toLowerCase().includes("already")) throw new HttpError(409, "Este e-mail já tem cadastro. Fale com o suporte para vincular.");
    throw new HttpError(400, "Não foi possível criar o acesso. Confira os dados.");
  }
  const { data, error: e2 } = await admin
    .from("memberships")
    .insert({ tenant_id: tenant.id, user_id: criado.user.id, papel: body.papel, nome: body.nome, setores: body.setores ?? [] })
    .select("id,tenant_id,user_id,papel,nome,setores,ativo")
    .single();
  if (e2) {
    await admin.auth.admin.deleteUser(criado.user.id);
    throw fromDbError(e2);
  }
  if (body.pin) {
    const { error: e3 } = await admin.rpc("definir_pin", { p_membership: data.id, p_pin: body.pin });
    if (e3) {
      await admin.from("memberships").delete().eq("id", data.id);
      await admin.auth.admin.deleteUser(criado.user.id);
      throw fromDbError(e3);
    }
  }
  return json({ ...data, tem_pin: !!body.pin }, 201);
});

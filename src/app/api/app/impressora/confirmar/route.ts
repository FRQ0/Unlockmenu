// O computador da cozinha avisa que já imprimiu estes pedidos (senão eles voltam para a fila em 1 minuto).
import { z } from "zod";
import { json, readJson } from "@/lib/http";
import { staffRoute } from "@/lib/route";
import { uuid } from "@/lib/schemas";
import { confirmarImpressao } from "@/lib/impressao";

const corpo = z.object({ pedidos: z.array(uuid).min(1).max(50), area: z.string().trim().max(20).nullable().optional() }).strict();

export const POST = staffRoute(["dono", "gerente", "garcom", "cozinha"], async ({ supabase, tenant }, req) => {
  const b = corpo.parse(await readJson(req));
  return json({ confirmados: await confirmarImpressao(supabase, tenant.id, b.pedidos, b.area || null) });
});

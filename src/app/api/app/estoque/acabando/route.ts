// Aviso de estoque acabando para toda a equipe (salão, cozinha e painel).
import { json } from "@/lib/http";
import { staffRoute } from "@/lib/route";
import { acabando } from "@/lib/estoque";

export const GET = staffRoute(undefined, async ({ supabase, tenant }) => json({ itens: await acabando(supabase, tenant.id) }));

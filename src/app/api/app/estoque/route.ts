// Estoque (dono/gerente): ler os itens e criar/editar um item com a lista de pratos que gastam ele.
import { fromDbError, json, readJson } from "@/lib/http";
import { staffRoute } from "@/lib/route";
import { estoqueSalvar } from "@/lib/schemas";
import { PODE_GERIR } from "@/lib/staff";
import { lerEstoque, movimentosRecentes } from "@/lib/estoque";

export const GET = staffRoute(PODE_GERIR, async ({ supabase, tenant }) => {
  const [itens, movs] = await Promise.all([lerEstoque(supabase, tenant.id), movimentosRecentes(supabase, tenant.id)]);
  return json({ itens, movs });
});

export const POST = staffRoute(PODE_GERIR, async ({ supabase, tenant }, req) => {
  const b = estoqueSalvar.parse(await readJson(req));
  const { data, error } = await supabase.rpc("estoque_salvar", {
    p_tenant: tenant.id, p_id: b.id ?? null, p_nome: b.nome, p_unidade: b.unidade, p_minimo: b.minimo,
    p_saldo_inicial: b.saldo_inicial ?? 0, p_receita: b.receita ?? null,
  });
  if (error) throw fromDbError(error);
  return json({ id: data });
});

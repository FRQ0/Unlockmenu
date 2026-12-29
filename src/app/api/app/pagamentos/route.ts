// Dono e gerente: pagamentos das mesas de hoje e ontem, com hora e quem lançou.
// Marca os que parecem repetidos (mesma mesa, mesma pessoa, mesmo valor e forma em até 5 min).
import { json } from "@/lib/http";
import { staffRoute } from "@/lib/route";
import { PODE_GERIR } from "@/lib/staff";
import { requireFeature } from "@/lib/plans";
import { todasLinhas } from "@/lib/todasLinhas";

type Linha = {
  id: string; metodo: string; valor: number; cliente: string | null; criado_em: string; criado_por: string | null; session_id: string;
  sessions: { encerrada_em: string | null; tables: { nome: string } | null } | null;
};

export const GET = staffRoute(PODE_GERIR, async ({ supabase, tenant }) => {
  requireFeature(tenant, "pagamentos");
  const desde = new Date(Date.now() - 48 * 3600_000).toISOString();
  const [linhas, { data: equipe }] = await Promise.all([
    todasLinhas(() =>
      supabase.from("pagamentos").select("id,metodo,valor,cliente,criado_em,criado_por,session_id,sessions(encerrada_em,tables(nome))")
        .eq("tenant_id", tenant.id).eq("status", "confirmado").not("session_id", "is", null).gte("criado_em", desde).order("criado_em", { ascending: false }),
      2000,
    ),
    supabase.from("memberships").select("user_id,nome").eq("tenant_id", tenant.id),
  ]);
  const nome = new Map((equipe ?? []).map((m) => [m.user_id as string, m.nome as string]));
  const lista = (linhas as unknown as Linha[]).map((p) => ({
    id: p.id, metodo: p.metodo, valor: Number(p.valor), cliente: p.cliente, criado_em: p.criado_em,
    por: p.criado_por ? (nome.get(p.criado_por) ?? null) : null,
    mesa: p.sessions?.tables?.nome ?? "Mesa", fechada: !!p.sessions?.encerrada_em, session_id: p.session_id,
  }));
  const repetido = new Set<string>();
  for (const a of lista)
    for (const b of lista)
      if (a.id !== b.id && a.session_id === b.session_id && a.metodo === b.metodo && a.valor === b.valor && (a.cliente ?? "") === (b.cliente ?? "")
        && Math.abs(new Date(a.criado_em).getTime() - new Date(b.criado_em).getTime()) <= 5 * 60_000) repetido.add(a.id);
  return json({ pagamentos: lista.map(({ session_id: _s, ...p }) => ({ ...p, repetido: repetido.has(p.id) })) });
});

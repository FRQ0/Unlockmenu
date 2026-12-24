import type { Metadata } from "next";
import { staffPage } from "@/lib/staff";
import { NotasFiscais } from "@/components/painel/NotasFiscais";

export const metadata: Metadata = { title: "Notas fiscais" };

type Sessao = { id: string; encerrada_em: string; tables: { nome: string } | { nome: string }[] | null; orders: { total: number | string; status: string }[] };

export default async function NotasPage() {
  const { supabase, tenant } = await staffPage(["dono"]);
  const desde = new Date(Date.now() - 30 * 86400_000).toISOString();
  const [{ data: sessoes }, { data: config }] = await Promise.all([
    supabase.from("sessions").select("id,encerrada_em,tables(nome),orders(total,status)").eq("tenant_id", tenant.id)
      .not("encerrada_em", "is", null).gte("encerrada_em", desde).order("encerrada_em", { ascending: false }).limit(300),
    supabase.from("nfce_config").select("cnpj,inscricao_estadual,razao_social,regime,serie,proximo_numero,csc_id,csc,ambiente,ligada").eq("tenant_id", tenant.id).maybeSingle(),
  ]);
  const contas = ((sessoes ?? []) as unknown as Sessao[])
    .map((s) => {
      const t = Array.isArray(s.tables) ? s.tables[0] : s.tables;
      const total = (s.orders ?? []).filter((o) => o.status !== "cancelado").reduce((x, o) => x + Number(o.total), 0);
      return { id: s.id, mesa: t?.nome ?? "Mesa", quando: s.encerrada_em, total: Math.round(total * 100) / 100 };
    })
    .filter((c) => c.total > 0);
  const { csc, ...semSegredo } = (config ?? {}) as Record<string, unknown>;
  return <NotasFiscais contas={contas} config={config ? { ...semSegredo, csc_guardado: !!csc } : null} />;
}

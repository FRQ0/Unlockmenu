import type { Metadata } from "next";
import { PODE_GERIR, staffPage } from "@/lib/staff";
import { lerEstoque, movimentosRecentes } from "@/lib/estoque";
import { AdminEstoque } from "@/components/painel/AdminEstoque";

export const metadata: Metadata = { title: "Estoque" };

export default async function EstoquePage() {
  const { supabase, tenant } = await staffPage(PODE_GERIR);
  const [itens, movs, { data: produtos }] = await Promise.all([
    lerEstoque(supabase, tenant.id),
    movimentosRecentes(supabase, tenant.id),
    supabase.from("products").select("id,nome,categories(nome)").eq("tenant_id", tenant.id).order("ordem"),
  ]);
  const lista = ((produtos ?? []) as unknown as { id: string; nome: string; categories: { nome: string } | { nome: string }[] | null }[]).map((p) => {
    const c = Array.isArray(p.categories) ? p.categories[0] : p.categories;
    return { id: p.id, nome: p.nome, categoria: c?.nome ?? null };
  });
  return <AdminEstoque inicial={itens} movsIniciais={movs} produtos={lista} />;
}

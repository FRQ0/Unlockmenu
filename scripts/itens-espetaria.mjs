// Uma vez só: põe no cardápio da Espetaria do Fabinho os itens pedidos em 19/12/2026.
// Roda no build (prebuild). Não repete: pula o que já existe com o mesmo nome. Nunca quebra o build.
import { createClient } from "@supabase/supabase-js";

const ITENS = [
  { cat: "Porções", nome: "Frios (inteira)", preco: 60 },
  { cat: "Porções", nome: "Frios (meia)", preco: 35 },
  { cat: "Porções", nome: "Palmito", preco: 25 },
  { cat: "Porções", nome: "Jiló", preco: 25 },
  { cat: "Porções", nome: "Amendoim", preco: 7 },
  { cat: "Porções", nome: "Frango assado", preco: 55 },
  { cat: "Guarnições", nome: "Guariroba", preco: 20 },
  { cat: "Guarnições", nome: "Maionese", preco: 20 },
  { cat: "Guarnições", nome: "Feijão tropeiro", preco: 25 },
  { cat: "Guarnições", nome: "Farofa", preco: 15 },
  { cat: "Cervejas lata", nome: "Budweiser lata 350 ml", preco: 8 },
];
const norm = (s) => s.toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "").trim();

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key || url.includes("exemplo")) return console.log("[itens-espetaria] sem chave no build, pulei");
  const db = createClient(url, key, { auth: { persistSession: false } });
  const { data: t } = await db.from("tenants").select("id").eq("slug", "espetaria-do-fabinho").maybeSingle();
  if (!t) return console.log("[itens-espetaria] estabelecimento não achado, pulei");
  const [{ data: cats }, { data: prods }] = await Promise.all([
    db.from("categories").select("id,nome").eq("tenant_id", t.id),
    db.from("products").select("id,nome,ordem").eq("tenant_id", t.id),
  ]);
  const catId = new Map((cats ?? []).map((c) => [norm(c.nome), c.id]));
  const existe = new Set((prods ?? []).map((p) => norm(p.nome)));
  let ordem = Math.max(0, ...(prods ?? []).map((p) => p.ordem ?? 0)) + 1;
  for (const i of ITENS) {
    if (existe.has(norm(i.nome))) { console.log(`[itens-espetaria] já existe: ${i.nome}`); continue; }
    const categoria_id = catId.get(norm(i.cat));
    if (!categoria_id) { console.log(`[itens-espetaria] sem categoria ${i.cat}: ${i.nome}`); continue; }
    const { error } = await db.from("products").insert({ tenant_id: t.id, categoria_id, nome: i.nome, preco: i.preco, ordem: ordem++, disponivel: true });
    console.log(`[itens-espetaria] ${error ? `ERRO ${error.message}` : "ok"}: ${i.nome} R$ ${i.preco} em ${i.cat}`);
  }
}
main().catch((e) => console.log("[itens-espetaria] erro", e?.message ?? e)).finally(() => process.exit(0));

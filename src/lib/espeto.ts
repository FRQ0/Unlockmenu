// Jantinha (ou outro prato) "com espeto": o garçom escolhe qual espetinho vai junto.
// O preço segue o espetinho: preço do prato + (preço do espetinho escolhido − o espetinho mais barato).
// Quem é opção: os produtos disponíveis da categoria "Espetinhos" (ou, sem ela, os que começam com "Espetinho de"
// e não são "+ acomp.").
type P = { id: string; nome: string; preco: number; categoria_id: string | null; disponivel?: boolean };
type C = { id: string; nome: string };

export const normalizar = (s: string) => s.toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "").trim();

/** O prato pede para escolher o espetinho? (ex.: "Jantinha com espeto") */
export function pedeEspeto(nome: string): boolean {
  const n = normalizar(nome);
  return /\bcom espet(o|inho)s?\b/.test(n) && !n.startsWith("espetinho de");
}

/** Espetinhos que podem ir junto, mais barato primeiro. */
export function opcoesEspeto<T extends P>(produtos: T[], categorias: C[]): T[] {
  const cat = categorias.find((c) => normalizar(c.nome) === "espetinhos");
  const lista = produtos.filter((p) =>
    p.disponivel !== false &&
    (cat ? p.categoria_id === cat.id : normalizar(p.nome).startsWith("espetinho de") && !normalizar(p.nome).includes("acomp")),
  );
  return lista.sort((a, b) => a.preco - b.preco || a.nome.localeCompare(b.nome, "pt-BR"));
}

/** "Espetinho de carne" -> "carne" */
export function nomeCurtoEspeto(nome: string): string {
  return nome.replace(/^\s*espetinhos?\s+(de\s+)?/i, "").trim() || nome;
}

export function precoComEspeto(precoPrato: number, espeto: { preco: number }, opcoes: { preco: number }[]): number {
  const base = opcoes.length ? Math.min(...opcoes.map((o) => o.preco)) : espeto.preco;
  return Math.round((precoPrato + Math.max(0, espeto.preco - base)) * 100) / 100;
}

export function nomeComEspeto(prato: string, espeto: string): string {
  return `${prato} (${nomeCurtoEspeto(espeto)})`;
}

/** Vai na observação na hora de criar o pedido (a cozinha já vê mesmo se imprimir antes do ajuste). */
export function obsEspeto(espeto: string, obs?: string | null): string {
  const t = `Espeto: ${nomeCurtoEspeto(espeto)}`;
  return (obs?.trim() ? `${t} · ${obs.trim()}` : t).slice(0, 200);
}

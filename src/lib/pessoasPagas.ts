// Mesa dividida por pessoa: quem já pagou tudo o que pediu "sai" da mesa
// (some da conta e da lista de nomes ao fazer pedido).
//
// O nome é comparado exatamente como aparece no cartão da conta (só sem espaços
// nas pontas). Antes comparava sem maiúsculas, e isso juntava "rafael" (já pago)
// com um "Rafael" que pediu depois: a soma dos dois nunca fechava, e o cartão
// pago ficava na conta com "Pago ✓".
type ItemConta = { quantidade: number; preco: number; cliente: string | null };
type ContaBase = { pedidos: { itens: ItemConta[] }[]; pagamentos: { valor: number; cliente: string | null }[] };

const r2 = (n: number) => Math.round(n * 100) / 100;
const chave = (nome: string) => nome.trim();

/** Nomes (como estão no cartão) que já pagaram tudo o que pediram. */
export function pessoasQuePagaram(c: ContaBase): Set<string> {
  const total = new Map<string, number>();
  const pago = new Map<string, number>();
  for (const p of c.pedidos) for (const i of p.itens) {
    if (!i.cliente) continue;
    const k = chave(i.cliente);
    total.set(k, r2((total.get(k) ?? 0) + i.preco * i.quantidade));
  }
  for (const pg of c.pagamentos) {
    if (!pg.cliente) continue;
    const k = chave(pg.cliente);
    pago.set(k, r2((pago.get(k) ?? 0) + pg.valor));
  }
  const prontos = new Set<string>();
  for (const [k, t] of total) if (t > 0 && (pago.get(k) ?? 0) >= t) prontos.add(k);
  return prontos;
}

/** A pessoa já pagou tudo e saiu da mesa? */
export const jaPagou = (pagaram: Set<string>, nome: string | null) => !!nome && pagaram.has(chave(nome));

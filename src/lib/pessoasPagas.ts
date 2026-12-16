// Mesa dividida por pessoa: quem já pagou tudo o que pediu "sai" da mesa
// (some da conta e da lista de nomes ao fazer pedido).
type ItemConta = { quantidade: number; preco: number; cliente: string | null };
type ContaBase = { pedidos: { itens: ItemConta[] }[]; pagamentos: { valor: number; cliente: string | null }[] };

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Nomes que já pagaram tudo (em minúsculas, para comparar). */
export function pessoasQuePagaram(c: ContaBase): Set<string> {
  const total = new Map<string, number>();
  const pago = new Map<string, number>();
  for (const p of c.pedidos) for (const i of p.itens) {
    if (!i.cliente) continue;
    const k = i.cliente.toLowerCase();
    total.set(k, r2((total.get(k) ?? 0) + i.preco * i.quantidade));
  }
  for (const pg of c.pagamentos) {
    if (!pg.cliente) continue;
    const k = pg.cliente.toLowerCase();
    pago.set(k, r2((pago.get(k) ?? 0) + pg.valor));
  }
  const prontos = new Set<string>();
  for (const [k, t] of total) if (t > 0 && (pago.get(k) ?? 0) >= t) prontos.add(k);
  return prontos;
}

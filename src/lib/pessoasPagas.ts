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

// Mesa que fica aberta dias (balcão): a pessoa paga, vai embora e volta depois com o mesmo nome.
// Sem isto, o que ela já pagou voltava para a conta junto com o novo, como se fosse cobrar de novo.
// Regra: o que cada nome pagou cobre os itens mais antigos dele primeiro (os pedidos já vêm em ordem
// de horário). Item coberto inteiro sai da conta; o que sobrar de pagamento abate do que está aberto.

/** Conta só com o que está em aberto: itens já pagos saem e o pagamento já usado neles também. */
export function contaEmAberto<
  I extends ItemConta,
  P extends { itens: I[] },
  G extends { valor: number; cliente: string | null },
>(c: { pedidos: P[]; pagamentos: G[] }): { pedidos: P[]; pagamentos: G[]; sairam: string[] } {
  const pago = new Map<string, number>();
  for (const pg of c.pagamentos) {
    if (!pg.cliente) continue;
    const k = chave(pg.cliente);
    pago.set(k, r2((pago.get(k) ?? 0) + pg.valor));
  }
  const usado = new Map<string, number>();
  const quitado = new Set<I>();
  const travou = new Set<string>(); // nome que já tem item não coberto: dali em diante fica tudo aberto
  for (const p of c.pedidos) for (const i of p.itens) {
    if (!i.cliente) continue;
    const k = chave(i.cliente);
    const tem = pago.get(k) ?? 0;
    const antes = usado.get(k) ?? 0;
    const depois = r2(antes + i.preco * i.quantidade);
    // cobre na ordem até o primeiro item que o pagamento não cobre; dele em diante fica em aberto
    if (tem > 0 && depois <= tem + 0.009 && !travou.has(k)) {
      quitado.add(i);
      usado.set(k, depois);
    } else travou.add(k);
  }
  const pedidos = c.pedidos.map((p) => ({ ...p, itens: p.itens.filter((i) => !quitado.has(i)) })).filter((p) => p.itens.length);
  const abertos = new Set(pedidos.flatMap((p) => p.itens.map((i) => (i.cliente ? chave(i.cliente) : ""))));
  // tira de cada pagamento o que já foi usado nos itens pagos (os mais antigos primeiro)
  const resta = new Map(usado);
  const pagamentos: G[] = [];
  for (const pg of c.pagamentos) {
    const k = pg.cliente ? chave(pg.cliente) : null;
    const gastar = k ? Math.min(resta.get(k) ?? 0, pg.valor) : 0;
    if (k && gastar > 0) resta.set(k, r2((resta.get(k) ?? 0) - gastar));
    const valor = r2(pg.valor - gastar);
    if (valor > 0.009) pagamentos.push({ ...pg, valor });
  }
  const sairam = [...new Set(c.pedidos.flatMap((p) => p.itens.filter((i) => quitado.has(i) && !abertos.has(chave(i.cliente!))).map((i) => chave(i.cliente!))))];
  // quem saiu leva junto o que pagou a mais (ex.: pagamento lançado duas vezes): não abate da conta dos outros
  const saiu = new Set(sairam);
  return { pedidos, pagamentos: pagamentos.filter((pg) => !(pg.cliente && saiu.has(chave(pg.cliente)))), sairam };
}

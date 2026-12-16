// Junta itens iguais da conta: 10 pedidos de "1× Antarctica" viram "10× Antarctica".
export type ItemAgrupavel = { nome: string; quantidade: number; preco: number; observacao?: string | null };

export function agruparItens<T extends ItemAgrupavel>(itens: T[]): T[] {
  const mapa = new Map<string, T>();
  for (const i of itens) {
    const k = `${i.nome}\u0001${i.preco}\u0001${i.observacao ?? ""}`;
    const atual = mapa.get(k);
    if (atual) mapa.set(k, { ...atual, quantidade: atual.quantidade + i.quantidade });
    else mapa.set(k, { ...i });
  }
  return [...mapa.values()];
}

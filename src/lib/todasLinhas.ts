// O Supabase entrega no máximo 1.000 linhas por consulta (e corta o resto sem avisar).
// Aqui pede de 1.000 em 1.000 até acabar, para os totais de 7 e 30 dias saírem completos.
type Pagina<T> = { range(de: number, ate: number): PromiseLike<{ data: T[] | null; error: unknown }> };

export async function todasLinhas<T>(montar: () => Pagina<T>, maximo = 200_000): Promise<T[]> {
  const tamanho = 1000;
  const linhas: T[] = [];
  for (let de = 0; de < maximo; de += tamanho) {
    const { data, error } = await montar().range(de, de + tamanho - 1);
    if (error) {
      console.error("todasLinhas", error);
      break;
    }
    linhas.push(...(data ?? []));
    if (!data || data.length < tamanho) break;
  }
  return linhas;
}

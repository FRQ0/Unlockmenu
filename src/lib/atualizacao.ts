// Regras para a tela se atualizar sozinha sem atrapalhar quem está usando:
// não troca nada com alguém digitando, com janela aberta ou mexendo na tela.

let ultimaInteracao = 0;
const travas = new Set<string>();

export function registrarInteracao(agora = Date.now()) {
  ultimaInteracao = agora;
}

/** Um componente segura a atualização enquanto tem trabalho não salvo (ex.: comanda com itens). */
export function segurarAtualizacao(chave: string, ligado: boolean) {
  if (ligado) travas.add(chave);
  else travas.delete(chave);
}

export type Ocupacao = { quietoMs: number; contarFoco: boolean };

export function telaOcupada({ quietoMs, contarFoco }: Ocupacao, agora = Date.now()): boolean {
  if (typeof document === "undefined") return true;
  if (travas.size > 0) return true;
  if (contarFoco) {
    const a = document.activeElement as HTMLElement | null;
    if (a && (a.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))) return true;
  }
  // janelas (modais) abertas: pode ter algo digitado ainda não salvo
  if (document.querySelector('[role="dialog"], [aria-modal="true"], .fixed.inset-0, [data-segura-atualizacao]')) return true;
  return agora - ultimaInteracao < quietoMs;
}

/** Evita recarregar em loop se o aparelho insistir em mostrar a versão velha. */
export function podeRecarregarPara(versaoNova: string, salvo: string | null, agora = Date.now()): boolean {
  if (!salvo) return true;
  try {
    const s = JSON.parse(salvo) as { v?: string; t?: number };
    return !(s.v === versaoNova && typeof s.t === "number" && agora - s.t < 10 * 60_000);
  } catch {
    return true;
  }
}

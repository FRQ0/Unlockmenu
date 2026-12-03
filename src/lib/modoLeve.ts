// Modo leve: sem sombras, animações e transparências. Liga sozinho em computador fraco
// (poucos núcleos/memória) e pode ser ligado/desligado no menu.
const CHAVE = "modo_leve";

export function preferenciaLeve(): boolean | null {
  try {
    const v = localStorage.getItem(CHAVE);
    return v === null ? null : v === "1";
  } catch {
    return null;
  }
}

export function computadorFraco(): boolean {
  const n = navigator as Navigator & { deviceMemory?: number };
  const desktop = matchMedia("(pointer: fine)").matches || !("ontouchstart" in window);
  return desktop && ((n.hardwareConcurrency ?? 8) <= 4 || (n.deviceMemory ?? 8) <= 4);
}

export function aplicarModoLeve(ligado: boolean) {
  document.documentElement.classList.toggle("leve", ligado);
}

export function salvarModoLeve(ligado: boolean) {
  try {
    localStorage.setItem(CHAVE, ligado ? "1" : "0");
  } catch {}
  aplicarModoLeve(ligado);
}

export function modoLeveAtual(): boolean {
  return preferenciaLeve() ?? computadorFraco();
}

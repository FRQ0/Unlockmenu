// Ajudas da tela da mesa: cores fixas da Espetaria do Fabinho e uma mesa de mentira
// que só existe no endereço de PRÉVIA (para mostrar a tela sem abrir conta numa mesa real).
import type { TenantPublico } from "./public-data";
import { ehFabinho } from "./marcaCasa";

export const TOKEN_PREVIA = "0".repeat(32);

export function mesaDaPrevia(token: string) {
  if ((token !== "previa" && token !== TOKEN_PREVIA) || process.env.VERCEL_ENV !== "preview") return null;
  return { id: "previa", nome: "Mesa 07", token: TOKEN_PREVIA };
}

/** Espetaria do Fabinho: vermelho fogo e marrom brasa do logo, no lugar das cores cadastradas. */
export function temaDaCasa(t: TenantPublico): TenantPublico {
  return ehFabinho(t.slug) ? { ...t, cor_primaria: "#B3221A", cor_secundaria: "#4E1A0F" } : t;
}

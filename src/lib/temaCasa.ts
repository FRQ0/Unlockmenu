// Cores fixas da Espetaria e Assados do Fabinho nas telas do cliente (tiradas do logo),
// no lugar das cores cadastradas no painel. As outras casas seguem com as cadastradas.
import type { TenantPublico } from "./public-data";
import { ehFabinho } from "./marcaCasa";

export function temaDaCasa(t: TenantPublico): TenantPublico {
  return ehFabinho(t.slug) ? { ...t, cor_primaria: "#B3221A", cor_secundaria: "#4E1A0F" } : t;
}

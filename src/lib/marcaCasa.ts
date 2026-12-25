// Identidade de cada casa nos painéis (sistema sob medida): a Espetaria do Fabinho usa o logo e as
// cores dela no lugar da marca Queiroz Gestão. As outras casas seguem com a marca padrão.
export const LOGO_FABINHO = "/brand/fabinho-logo.webp";

export function ehFabinho(nomeOuSlug?: string | null) {
  return !!nomeOuSlug && /fabinho/i.test(nomeOuSlug);
}

/** Valor do atributo data-casa (as cores ficam em globals.css) ou undefined para a marca padrão. */
export function casaDe(nomeOuSlug?: string | null) {
  return ehFabinho(nomeOuSlug) ? "fabinho" : undefined;
}

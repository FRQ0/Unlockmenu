// Entrar com PIN: peças sem dependência de servidor (dá para testar).

/** Cookie que lembra de qual casa é este celular, para o PIN não pedir código. Não é segredo. */
export const CASA_COOKIE = "um_casa";
/** Sistema feito para a Espetaria: o PIN já vem com a casa dela, sem digitar código. */
export const CASA_PADRAO = process.env.NEXT_PUBLIC_CASA_PADRAO || "espetaria-do-fabinho";
/** A sessão fica guardada por 400 dias (o máximo que os navegadores aceitam). */
export const SESSAO_MAX_AGE = 400 * 24 * 60 * 60;

/** Garçom sem e-mail: o acesso usa um e-mail interno que nunca recebe nada. */
const DOMINIO_INTERNO = "pin.unlock-menu.vercel.app";
export function emailInterno(id: string) {
  return `garcom-${id}@${DOMINIO_INTERNO}`;
}
export function ehEmailInterno(email: string | null | undefined) {
  return !!email && email.toLowerCase().endsWith(`@${DOMINIO_INTERNO}`);
}

const SLUG = /^[a-z0-9-]{3,40}$/;
/** Qual casa usar no login por PIN: o link (?casa=), depois o que o celular lembra, depois a casa padrão. */
export function escolherCasa(doLink: string | undefined, lembrada: string | undefined, unica: string | undefined) {
  for (const s of [doLink, lembrada, unica]) if (s && SLUG.test(s)) return s;
  return undefined;
}

/** Navegador de dentro do WhatsApp/Instagram/Facebook costuma esquecer o login ao fechar. */
export function navegadorDeApp(ua: string | null | undefined) {
  if (!ua) return null;
  if (/WhatsApp/i.test(ua)) return "WhatsApp";
  if (/Instagram/i.test(ua)) return "Instagram";
  if (/FBAN|FBAV|FB_IAB/i.test(ua)) return "Facebook";
  return null;
}
export function ehAndroid(ua: string | null | undefined) {
  return !!ua && /Android/i.test(ua);
}

/** Funções que aparecem na tela de entrar, na ordem. O dono entra por "Gerente". */
export const FUNCOES = [
  { papel: "garcom", nome: "Garçom" },
  { papel: "gerente", nome: "Gerente" },
  { papel: "cozinha", nome: "Cozinha" },
] as const;
export function papelConfere(escolhido: string, papel: string) {
  return escolhido === papel || (escolhido === "gerente" && papel === "dono");
}

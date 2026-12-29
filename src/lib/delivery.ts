// Delivery de fora (site de pedido direto do estabelecimento): monta o pedido que entra
// na mesa "Delivery" do salão. Regras:
//  * o delivery só entra no sistema se o estabelecimento tiver uma mesa ativa chamada "Delivery"
//    (é a chave de liga/desliga do lado do bar; sem ela, nada é gravado);
//  * o site manda só o NOME do produto e a quantidade; preço e disponibilidade vêm sempre do banco;
//  * jantinha "com espeto" segue a mesma regra da comanda do garçom (lib/espeto).
import { z } from "zod";
import { nomeComEspeto, nomeCurtoEspeto, normalizar, obsEspeto, opcoesEspeto, pedeEspeto, precoComEspeto } from "./espeto";

const txt = (max: number) => z.string().trim().max(max);

// Ajustes do delivery por estabelecimento (o que o painel ainda não tem campo para guardar).
// taxa: taxa de entrega em reais (entra no pedido e no caixa). domingo: produto em destaque aos domingos.
// soSistema: o pedido nunca vai pelo WhatsApp; entra direto no sistema (cria a mesa "Delivery" se faltar)
// e a tela fica mais fácil (categorias todas à vista, botões grandes).
export const AJUSTES_DELIVERY: Record<string, { taxa?: number; domingo?: string; soSistema?: boolean }> = {
  "espetaria-do-fabinho": { taxa: 5, domingo: "Frango assado", soSistema: true },
};
export const ajustesDelivery = (slug: string) => AJUSTES_DELIVERY[slug] ?? {};
export const ehDomingo = (agora = new Date()) => agora.toLocaleDateString("en-US", { timeZone: "America/Sao_Paulo", weekday: "short" }) === "Sun";

export const deliveryPedido = z
  .object({
    slug: z.string().regex(/^[a-z0-9-]{3,40}$/),
    ref: z.string().regex(/^[a-z0-9]{6,16}$/),
    pagarOnline: z.boolean().optional(),
    itens: z
      .array(z.object({ nome: txt(80).min(1), qtd: z.number().int().min(1).max(50), espeto: txt(80).min(1).optional() }).strict())
      .min(1)
      .max(40),
    cliente: z
      .object({
        nome: txt(60).min(1),
        telefone: z.string().trim().regex(/^[0-9()+\-\s]{8,20}$/).optional(),
        tipo: z.enum(["entrega", "retirada"]),
        endereco: txt(160).optional(),
        referencia: txt(100).optional(),
        pagamento: txt(30).min(1),
        troco: txt(20).optional(),
        obs: txt(200).optional(),
      })
      .strict(),
  })
  .strict();
export type DeliveryPedido = z.infer<typeof deliveryPedido>;

type Prod = { id: string; nome: string; preco: number; categoria_id: string | null; disponivel?: boolean };
type Cat = { id: string; nome: string };
export type ItemPronto = { product_id: string | null; nome: string; preco: number; quantidade: number; observacao: string | null };

/** A mesa que recebe o delivery: ativa e chamada "Delivery". */
export function acharMesaDelivery<T extends { nome: string }>(mesas: T[]): T | null {
  return mesas.find((m) => normalizar(m.nome) === "delivery") ?? null;
}

/** Casa os itens do site com os produtos do banco. Devolve os itens prontos ou o que não deu certo. */
export function montarItens(itens: DeliveryPedido["itens"], produtos: Prod[], categorias: Cat[]): { ok: ItemPronto[]; faltando: string[] } {
  const disponiveis = produtos.filter((p) => p.disponivel !== false);
  const porNome = new Map(disponiveis.map((p) => [normalizar(p.nome), p]));
  const opcoes = opcoesEspeto(disponiveis, categorias);
  const ok: ItemPronto[] = [];
  const faltando: string[] = [];
  for (const i of itens) {
    const p = porNome.get(normalizar(i.nome));
    if (!p) { faltando.push(i.nome); continue; }
    if (pedeEspeto(p.nome)) {
      const alvo = normalizar(i.espeto ?? "");
      const esp = opcoes.find((o) => normalizar(o.nome) === alvo || normalizar(nomeCurtoEspeto(o.nome)) === alvo);
      if (!esp) { faltando.push(`${i.nome} (${i.espeto ?? "sem espetinho"})`); continue; }
      ok.push({ product_id: p.id, nome: nomeComEspeto(p.nome, esp.nome), preco: precoComEspeto(Number(p.preco), esp, opcoes), quantidade: i.qtd, observacao: obsEspeto(esp.nome) });
    } else {
      ok.push({ product_id: p.id, nome: p.nome, preco: Number(p.preco), quantidade: i.qtd, observacao: null });
    }
  }
  return { ok, faltando };
}

/** Observação do pedido (aparece na comanda e na impressão). Máximo 200 caracteres. */
export function observacaoDelivery(ref: string, c: DeliveryPedido["cliente"]): string {
  const partes = [
    `DELIVERY #${ref}`,
    c.tipo === "entrega" ? "Entrega" : "Retira no local",
    c.nome,
    c.telefone ? `Tel: ${c.telefone}` : "",
    c.tipo === "entrega" && c.endereco ? c.endereco : "",
    c.tipo === "entrega" && c.referencia ? `Ref: ${c.referencia}` : "",
    c.pagamento + (c.troco ? ` (troco p/ ${c.troco})` : ""),
    c.obs ? `Obs: ${c.obs}` : "",
  ].filter(Boolean);
  const t = partes.join(" · ").replace(/\s+/g, " ");
  return t.length > 200 ? t.slice(0, 199) + "…" : t;
}

/** Nome da pessoa na conta da mesa Delivery (permite receber por pessoa). Máximo 30. */
export function clienteNaConta(nome: string): string {
  const n = nome.trim().replace(/\s+/g, " ");
  return (n.length > 30 ? n.slice(0, 30) : n) || "Delivery";
}

/** Taxa de entrega vira uma linha do pedido, para contar no caixa como o resto. */
export function itemTaxa(taxa: number | undefined, tipo: "entrega" | "retirada"): ItemPronto | null {
  if (tipo !== "entrega" || !taxa || taxa <= 0) return null;
  return { product_id: null, nome: "Taxa de entrega", preco: Math.round(taxa * 100) / 100, quantidade: 1, observacao: null };
}

export const totalItens = (itens: ItemPronto[]) => Math.round(itens.reduce((s, i) => s + i.preco * i.quantidade, 0) * 100) / 100;

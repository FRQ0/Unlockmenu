import { describe, expect, it } from "vitest";
import { acharMesaDelivery, ajustesDelivery, clienteNaConta, deliveryPedido, ehDomingo, itemTaxa, montarItens, observacaoDelivery, totalItens } from "@/lib/delivery";

const cats = [{ id: "c1", nome: "Espetinhos" }, { id: "c2", nome: "Jantinha" }];
const prods = [
  { id: "p1", nome: "Espetinho de carne", preco: 11, categoria_id: "c1", disponivel: true },
  { id: "p2", nome: "Espetinho de coração", preco: 11, categoria_id: "c1", disponivel: true },
  { id: "p3", nome: "Jantinha com espeto", preco: 27, categoria_id: "c2", disponivel: true },
  { id: "p4", nome: "Skol 600 ml", preco: 12, categoria_id: null, disponivel: true },
  { id: "p5", nome: "Esgotado", preco: 5, categoria_id: null, disponivel: false },
];

describe("delivery", () => {
  it("só liga com a mesa Delivery", () => {
    expect(acharMesaDelivery([{ nome: "Mesa 1" }])).toBeNull();
    expect(acharMesaDelivery([{ nome: "Mesa 1" }, { nome: " delivery " }])).toEqual({ nome: " delivery " });
  });

  it("casa por nome, com preço do banco, e escolhe o espetinho da jantinha", () => {
    const r = montarItens(
      [{ nome: "espetinho de carne", qtd: 2 }, { nome: "Jantinha com espeto", qtd: 1, espeto: "Espetinho de coração" }, { nome: "Skol 600 ml", qtd: 1 }],
      prods, cats,
    );
    expect(r.faltando).toEqual([]);
    expect(r.ok[0]).toMatchObject({ product_id: "p1", preco: 11, quantidade: 2 });
    expect(r.ok[1]).toMatchObject({ product_id: "p3", nome: "Jantinha com espeto (coração)", preco: 27, observacao: "Espeto: coração" });
    expect(totalItens(r.ok)).toBe(61);
  });

  it("recusa item que não existe, esgotado ou jantinha sem espetinho", () => {
    const r = montarItens([{ nome: "Pizza", qtd: 1 }, { nome: "Esgotado", qtd: 1 }, { nome: "Jantinha com espeto", qtd: 1 }], prods, cats);
    expect(r.ok).toEqual([]);
    expect(r.faltando).toHaveLength(3);
  });

  it("observação cabe em 200 e começa pela ref", () => {
    const o = observacaoDelivery("abc123", { nome: "Ana", tipo: "entrega", endereco: "Rua A, 10, Centro".repeat(9), pagamento: "Dinheiro", troco: "100" });
    expect(o.startsWith("DELIVERY #abc123 · Entrega · Ana")).toBe(true);
    expect(o.length).toBeLessThanOrEqual(200);
    expect(observacaoDelivery("abc123", { nome: "Bia", tipo: "retirada", endereco: "x", pagamento: "Pix" })).toBe("DELIVERY #abc123 · Retira no local · Bia · Pix");
  });

  it("nome na conta tem até 30 letras", () => {
    expect(clienteNaConta("  Maria   da Silva  ")).toBe("Maria da Silva");
    expect(clienteNaConta("x".repeat(40))).toHaveLength(30);
  });

  it("valida o que chega do site", () => {
    const bom = { slug: "espetaria-do-fabinho", ref: "k3j9a1b2", itens: [{ nome: "Skol 600 ml", qtd: 1 }], cliente: { nome: "Ana", tipo: "retirada", pagamento: "Pix" } };
    expect(deliveryPedido.safeParse(bom).success).toBe(true);
    expect(deliveryPedido.safeParse({ ...bom, itens: [{ nome: "Skol", qtd: 0 }] }).success).toBe(false);
    expect(deliveryPedido.safeParse({ ...bom, preco: 1 }).success).toBe(false);
    expect(deliveryPedido.safeParse({ ...bom, ref: "../x" }).success).toBe(false);
  });

  it("taxa de entrega vira linha do pedido só na entrega", () => {
    expect(itemTaxa(5, "entrega")).toMatchObject({ product_id: null, nome: "Taxa de entrega", preco: 5, quantidade: 1 });
    expect(itemTaxa(5, "retirada")).toBeNull();
    expect(itemTaxa(undefined, "entrega")).toBeNull();
    expect(ajustesDelivery("espetaria-do-fabinho").taxa).toBe(5);
    expect(ajustesDelivery("outra-loja")).toEqual({});
  });

  it("domingo no horário de Brasília", () => {
    expect(ehDomingo(new Date("2026-12-27T15:00:00Z"))).toBe(true); // domingo meio-dia
    expect(ehDomingo(new Date("2026-12-28T02:00:00Z"))).toBe(true); // domingo 23h em SP
    expect(ehDomingo(new Date("2026-12-28T04:00:00Z"))).toBe(false); // segunda 1h em SP
  });
});

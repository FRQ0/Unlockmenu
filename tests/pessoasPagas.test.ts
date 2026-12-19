import { describe, expect, it } from "vitest";
import { jaPagou, pessoasQuePagaram } from "@/lib/pessoasPagas";

const item = (cliente: string | null, preco: number, quantidade = 1) => ({ cliente, preco, quantidade });

describe("quem já pagou sai da conta da mesa", () => {
  it("cartão pago sai mesmo com outro nome igual em maiúscula ainda devendo (rafael x Rafael)", () => {
    const pagaram = pessoasQuePagaram({
      pedidos: [{ itens: [item("rafael", 6, 3), item("rafael", 4), item("rafael", 11)] }, { itens: [item("Rafael", 35), item("Rafael", 12, 2), item("Rafael", 5)] }],
      pagamentos: [{ cliente: "rafael", valor: 33 }],
    });
    expect(jaPagou(pagaram, "rafael")).toBe(true);
    expect(jaPagou(pagaram, "Rafael")).toBe(false);
  });

  it("quem pagou só parte continua na conta", () => {
    const pagaram = pessoasQuePagaram({ pedidos: [{ itens: [item("Matraca", 51)] }], pagamentos: [{ cliente: "Matraca", valor: 20 }] });
    expect(jaPagou(pagaram, "Matraca")).toBe(false);
  });

  it("mesa toda (sem nome) nunca some por aqui", () => {
    const pagaram = pessoasQuePagaram({ pedidos: [{ itens: [item(null, 10)] }], pagamentos: [{ cliente: null, valor: 10 }] });
    expect(jaPagou(pagaram, null)).toBe(false);
  });
});

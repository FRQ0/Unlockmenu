import { describe, expect, it } from "vitest";
import { contaEmAberto, jaPagou, pessoasQuePagaram } from "@/lib/pessoasPagas";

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

describe("quem pagou e voltou com o mesmo nome (mesa que fica aberta)", () => {
  // caso real do Renan na Mesa 01: pagou 55 à tarde, voltou à noite e pediu mais uma cerveja
  const conta = {
    pedidos: [
      { itens: [item("Renan", 15), item("Renan", 25)] },
      { itens: [item("Renan", 15), item("Joice", 20)] },
      { itens: [item("Renan", 15)] },
    ],
    pagamentos: [{ cliente: "Renan", valor: 55 }],
  };

  it("mostra só a cerveja nova, sem cobrar de novo o que ele já pagou", () => {
    const a = contaEmAberto(conta);
    const renan = a.pedidos.flatMap((p) => p.itens).filter((i) => i.cliente === "Renan");
    expect(renan).toEqual([item("Renan", 15)]);
    expect(a.pagamentos.filter((p) => p.cliente === "Renan")).toEqual([]);
    expect(a.pedidos.flatMap((p) => p.itens).some((i) => i.cliente === "Joice")).toBe(true);
    expect(a.sairam).toEqual([]);
  });

  it("quando paga a nova também, sai da conta de vez", () => {
    const a = contaEmAberto({ ...conta, pagamentos: [...conta.pagamentos, { cliente: "Renan", valor: 15 }] });
    expect(a.pedidos.flatMap((p) => p.itens).some((i) => i.cliente === "Renan")).toBe(false);
    expect(a.sairam).toEqual(["Renan"]);
  });

  it("pagou só parte: os itens continuam e o que já pagou abate do que falta", () => {
    const a = contaEmAberto({ pedidos: [{ itens: [item("Matraca", 51)] }], pagamentos: [{ cliente: "Matraca", valor: 20 }] });
    expect(a.pedidos[0].itens).toEqual([item("Matraca", 51)]);
    expect(a.pagamentos).toEqual([{ cliente: "Matraca", valor: 20 }]);
  });

  it("pagamento sem nome fica para a mesa toda", () => {
    const a = contaEmAberto({ pedidos: [{ itens: [item(null, 10)] }], pagamentos: [{ cliente: null, valor: 10 }] });
    expect(a.pedidos[0].itens).toEqual([item(null, 10)]);
    expect(a.pagamentos).toEqual([{ cliente: null, valor: 10 }]);
  });

  it("quem já saiu e pagou a mais (lançado duas vezes) não abate da conta dos outros", () => {
    const a = contaEmAberto({ pedidos: [{ itens: [item("Joice", 47), item("Dener", 48)] }], pagamentos: [{ cliente: "Joice", valor: 47 }, { cliente: "Joice", valor: 47 }] });
    expect(a.sairam).toEqual(["Joice"]);
    expect(a.pagamentos).toEqual([]);
  });
});

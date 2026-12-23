import { describe, expect, it } from "vitest";
import { podeRecarregarPara } from "@/lib/atualizacao";

describe("podeRecarregarPara", () => {
  const agora = 1_000_000_000;
  it("recarrega quando nunca recarregou", () => {
    expect(podeRecarregarPara("b", null, agora)).toBe(true);
  });
  it("não recarrega de novo para a mesma versão em menos de 10 min", () => {
    expect(podeRecarregarPara("b", JSON.stringify({ v: "b", t: agora - 60_000 }), agora)).toBe(false);
  });
  it("recarrega para a mesma versão depois de 10 min", () => {
    expect(podeRecarregarPara("b", JSON.stringify({ v: "b", t: agora - 11 * 60_000 }), agora)).toBe(true);
  });
  it("recarrega para outra versão", () => {
    expect(podeRecarregarPara("c", JSON.stringify({ v: "b", t: agora }), agora)).toBe(true);
  });
  it("ignora valor salvo estragado", () => {
    expect(podeRecarregarPara("b", "{", agora)).toBe(true);
  });
});

import { describe, expect, it } from "vitest";
import { ehEmailInterno, emailInterno, escolherCasa, navegadorDeApp, papelConfere } from "@/lib/pinEquipe";
import { funcionarioCriar, funcionarioEditar } from "@/lib/schemas";

describe("garçom com PIN, sem e-mail", () => {
  it("cria só com nome e PIN", () => {
    expect(funcionarioCriar.safeParse({ nome: "Zé", pin: "1234", papel: "garcom" }).success).toBe(true);
  });
  it("não cria sem PIN e sem e-mail", () => {
    expect(funcionarioCriar.safeParse({ nome: "Zé", papel: "garcom" }).success).toBe(false);
  });
  it("e-mail sem senha não passa", () => {
    expect(funcionarioCriar.safeParse({ nome: "Zé", pin: "1234", email: "z@z.com", papel: "garcom" }).success).toBe(false);
  });
  it("PIN só com 4 a 6 números", () => {
    expect(funcionarioCriar.safeParse({ nome: "Zé", pin: "12", papel: "garcom" }).success).toBe(false);
    expect(funcionarioCriar.safeParse({ nome: "Zé", pin: "12a4", papel: "garcom" }).success).toBe(false);
    expect(funcionarioEditar.safeParse({ pin: "123456" }).success).toBe(true);
    expect(funcionarioEditar.safeParse({ pin: null }).success).toBe(true);
  });
  it("e-mail interno é reconhecido", () => {
    expect(ehEmailInterno(emailInterno("abc"))).toBe(true);
    expect(ehEmailInterno("dono@gmail.com")).toBe(false);
  });
});

describe("login por PIN", () => {
  it("usa a casa do link, depois a lembrada, depois a padrão", () => {
    expect(escolherCasa("casa-a", "casa-b", "casa-c")).toBe("casa-a");
    expect(escolherCasa(undefined, "casa-b", "casa-c")).toBe("casa-b");
    expect(escolherCasa(undefined, undefined, "casa-c")).toBe("casa-c");
    expect(escolherCasa("../x", undefined, undefined)).toBe(undefined);
  });
  it("reconhece navegador do WhatsApp", () => {
    expect(navegadorDeApp("Mozilla/5.0 (Linux; Android 13) WhatsApp/2.24")).toBe("WhatsApp");
    expect(navegadorDeApp("Mozilla/5.0 (iPhone) Safari/604.1")).toBe(null);
  });
  it("PIN só vale na função certa; dono entra por Gerente", () => {
    expect(papelConfere("garcom", "garcom")).toBe(true);
    expect(papelConfere("garcom", "cozinha")).toBe(false);
    expect(papelConfere("cozinha", "garcom")).toBe(false);
    expect(papelConfere("gerente", "dono")).toBe(true);
    expect(papelConfere("garcom", "dono")).toBe(false);
  });
});

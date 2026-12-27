"use client";
// Botão grande e fixo de "Chamar garçom" no pé da tela (Espetaria do Fabinho).
// Fica sempre à mostra, na tela da mesa e no cardápio, e vira o aviso do chamado depois do toque.
import { Bell, Check, Footprints, Loader2 } from "lucide-react";
import type { EstadoChamado, TipoChamado } from "./useChamado";

type Props = {
  estado: EstadoChamado;
  erro: string | null;
  chamar: (tipo: TipoChamado) => void;
  cancelar: () => void;
};

export function BarraGarcom({ estado, erro, chamar, cancelar }: Props) {
  const chamado = estado.fase === "aberto" || estado.fase === "a_caminho";
  return (
    <div className="fixed inset-x-0 bottom-0 z-30 bg-gradient-to-t from-[#FBF4EA] via-[#FBF4EA] to-[#FBF4EA]/0 px-4 pt-6 pb-seguro" aria-live="polite">
      <div className="mx-auto max-w-md">
        {erro && (
          <p role="alert" className="mb-2 rounded-xl bg-white px-3 py-2 text-center text-base font-bold text-[#B3221A] shadow-suave">
            {erro}
          </p>
        )}
        {chamado ? (
          <div className={`rounded-[24px] px-5 py-4 text-center shadow-lg ${estado.fase === "a_caminho" ? "bg-estado-verde text-white" : "bg-[#E8A33D] text-[#1F120C]"}`}>
            <div className="flex items-center justify-center gap-3 text-2xl font-extrabold leading-tight">
              {estado.fase === "a_caminho" ? <Footprints className="h-8 w-8 shrink-0" /> : <Bell className="h-8 w-8 shrink-0 animate-bounce" />}
              <span>
                {estado.fase === "a_caminho"
                  ? `${estado.garcom ?? "O garçom"} está vindo`
                  : estado.tipo === "conta"
                    ? "Conta pedida!"
                    : "Garçom chamado!"}
              </span>
            </div>
            <p className="mt-1 text-base font-semibold opacity-90">
              {estado.fase === "a_caminho" ? "Já está indo até a sua mesa." : "Já avisamos a equipe. É só aguardar."}
            </p>
            <button onClick={cancelar} className="mt-2 text-sm font-bold underline underline-offset-4 opacity-80">
              Cancelar chamado
            </button>
          </div>
        ) : estado.fase === "atendido" ? (
          <div className="flex min-h-[84px] items-center justify-center gap-3 rounded-[24px] bg-white px-5 text-center text-xl font-extrabold text-[#1F120C] shadow-lg">
            <Check className="h-8 w-8 shrink-0 text-estado-verde" /> Atendido! Precisou, é só chamar.
          </div>
        ) : (
          <button
            onClick={() => chamar("garcom")}
            disabled={estado.fase === "enviando"}
            className="flex min-h-[88px] w-full items-center justify-center gap-3 rounded-[24px] border-b-4 border-[#7A140E] bg-[#B3221A] px-5 text-[28px] font-extrabold uppercase tracking-wide text-white shadow-lg transition active:translate-y-0.5 active:border-b-2 disabled:opacity-80"
          >
            {estado.fase === "enviando" ? <Loader2 className="h-9 w-9 animate-spin" /> : <Bell className="h-9 w-9" />}
            {estado.fase === "enviando" ? "Chamando..." : "Chamar garçom"}
          </button>
        )}
      </div>
    </div>
  );
}

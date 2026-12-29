"use client";
// Painel do dono: pagamentos das mesas de hoje e ontem. Dá para desfazer um lançado errado,
// também depois de a mesa fechar (fica registrado quem desfez). Os que parecem repetidos vêm marcados.
import { useEffect, useState } from "react";
import { Loader2, X } from "lucide-react";
import { preco } from "@/lib/format";
import { api } from "./api";

type Pag = { id: string; metodo: string; valor: number; cliente: string | null; criado_em: string; por: string | null; mesa: string; fechada: boolean; repetido: boolean };
const NOME_METODO: Record<string, string> = { pix: "Pix", debito: "Débito", credito: "Crédito", dinheiro: "Dinheiro" };
const quando = (s: string) => new Date(s).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });

export function PagamentosRecentes() {
  const [lista, setLista] = useState<Pag[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [desfazendo, setDesfazendo] = useState<string | null>(null);
  const [verTodos, setVerTodos] = useState(false);
  const carregar = () => api<{ pagamentos: Pag[] }>("/api/app/pagamentos", "GET").then((r) => setLista(r.pagamentos)).catch((e) => setErro(e.message));
  useEffect(() => {
    carregar();
  }, []);

  async function desfazer(p: Pag) {
    if (!confirm(`Desfazer ${NOME_METODO[p.metodo] ?? p.metodo} de ${preco(p.valor)} da ${p.mesa}${p.cliente ? ` (${p.cliente})` : ""}, lançado em ${quando(p.criado_em)}?${p.fechada ? "\n\nA mesa já foi fechada: a conta fica devendo esse valor." : ""}`)) return;
    setErro(null);
    setDesfazendo(p.id);
    try {
      await api(`/api/app/pagamentos/${p.id}`, "DELETE");
      await carregar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Erro ao desfazer");
    } finally {
      setDesfazendo(null);
    }
  }

  const repetidos = (lista ?? []).filter((p) => p.repetido).length;
  const mostrar = verTodos ? (lista ?? []) : (lista ?? []).slice(0, 15);
  return (
    <section className="card mt-3 p-5">
      <div className="flex flex-wrap items-baseline gap-2">
        <h2 className="font-bold">Pagamentos das mesas (hoje e ontem)</h2>
        {repetidos > 0 && <span className="ml-auto rounded-lg bg-estado-vermelho px-2 py-1 text-xs font-bold text-white">{repetidos} parecem repetidos</span>}
      </div>
      <p className="mt-1 text-xs text-grafite">Lançado errado ou em dobro? Toque no X para desfazer. Fica registrado quem desfez.</p>
      {erro && <p role="alert" className="mt-2 text-sm font-semibold text-estado-vermelho">{erro}</p>}
      {!lista ? (
        <div className="flex justify-center p-6"><Loader2 className="h-5 w-5 animate-spin" /></div>
      ) : !lista.length ? (
        <p className="mt-3 text-sm text-grafite">Nenhum pagamento de mesa nesses dois dias.</p>
      ) : (
        <div className="mt-3 divide-y divide-pedra text-sm">
          {mostrar.map((p) => (
            <div key={p.id} className={`flex items-center gap-2 py-2 ${p.repetido ? "rounded-lg bg-estado-vermelho/10 px-2" : ""}`}>
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{p.mesa}{p.cliente ? ` · ${p.cliente}` : ""} · {NOME_METODO[p.metodo] ?? p.metodo}{p.repetido ? " · parece repetido" : ""}</p>
                <p className="text-xs text-grafite">{quando(p.criado_em)}{p.por ? ` · lançado por ${p.por}` : ""}{p.fechada ? " · mesa fechada" : ""}</p>
              </div>
              <span className="tabular-nums font-bold">{preco(p.valor)}</span>
              <button onClick={() => desfazer(p)} disabled={desfazendo !== null} className="p-2 text-grafite" aria-label="Desfazer pagamento">
                {desfazendo === p.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <X className="h-4 w-4" />}
              </button>
            </div>
          ))}
          {lista.length > 15 && !verTodos && (
            <button onClick={() => setVerTodos(true)} className="w-full pt-2 text-center text-sm font-semibold text-grafite underline">Ver todos ({lista.length})</button>
          )}
        </div>
      )}
    </section>
  );
}

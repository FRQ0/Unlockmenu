"use client";
// Conta da mesa: tudo que foi pedido desde que a mesa abriu, com total; e o botão de fechar.
import { useEffect, useState } from "react";
import { pessoasQuePagaram } from "@/lib/pessoasPagas";
import { agruparItens } from "@/lib/agrupar";
import { Loader2, Plus, Printer, Receipt, Users, Wallet, X } from "lucide-react";
import { Pagamento, type PixConfig } from "./Pagamento";
import { preco } from "@/lib/format";
import { api } from "./api";

type Pag = { id: string; metodo: string; valor: number; recebido: number | null; cliente: string | null };
type Conta = { pedidos: Pedido[]; total: number; pagamentos: Pag[]; pago: number; falta: number };
const NOME_METODO: Record<string, string> = { pix: "Pix", debito: "Débito", credito: "Crédito", dinheiro: "Dinheiro" };
type Pedido = { id: string; status: string; total: number; criado_em: string; itens: { nome: string; quantidade: number; preco: number; observacao: string | null; cliente: string | null }[] };
const STATUS: Record<string, string> = { novo: "Anotado", preparando: "Anotado", pronto: "Anotado", entregue: "Entregue" };
const r2 = (n: number) => Math.round(n * 100) / 100;

type Parte = { nome: string | null; itens: { nome: string; quantidade: number; preco: number; observacao: string | null }[]; total: number; pago: number; falta: number };

/** Separa a conta por pessoa: o que cada um pediu, quanto já pagou e quanto falta. */
function separarPorPessoa(c: Conta): Parte[] {
  const mapa = new Map<string, Parte>();
  const parte = (nome: string | null) => {
    const k = nome ?? "";
    if (!mapa.has(k)) mapa.set(k, { nome, itens: [], total: 0, pago: 0, falta: 0 });
    return mapa.get(k)!;
  };
  for (const p of c.pedidos) for (const i of p.itens) {
    const x = parte(i.cliente);
    x.itens.push(i);
    x.total = r2(x.total + i.preco * i.quantidade);
  }
  for (const pg of c.pagamentos) parte(pg.cliente && mapa.has(pg.cliente) ? pg.cliente : null).pago += pg.valor;
  const lista = [...mapa.values()].map((x) => ({ ...x, itens: agruparItens(x.itens), pago: r2(x.pago), falta: Math.max(0, r2(x.total - x.pago)) }));
  // quem tem nome primeiro; "mesa toda" (sem nome) por último
  return lista.sort((a, b) => (a.nome === null ? 1 : b.nome === null ? -1 : a.nome.localeCompare(b.nome)));
}

export function ContaMesa({
  mesa,
  onFechar,
  onNovoPedido,
  onFechada,
  pix,
  comPagamento,
  infinitepay = false,
  permiteDinheiro = true,
  onLiberar,
}: {
  mesa: { id: string; nome: string };
  onFechar: () => void;
  onNovoPedido: () => void;
  onFechada: () => void;
  pix: PixConfig;
  comPagamento: boolean;
  infinitepay?: boolean;
  permiteDinheiro?: boolean;
  onLiberar?: () => Promise<void>;
}) {
  const [dados, setDados] = useState<Conta | null>(null);
  const [pagando, setPagando] = useState(false);
  const [fechando, setFechando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [fechadaCom, setFechadaCom] = useState<number | null>(null);
  const [porPessoa, setPorPessoa] = useState(true);
  const [cobrarDe, setCobrarDe] = useState<{ nome: string | null; valor: number } | null>(null);
  const todasPartes = dados ? separarPorPessoa(dados) : [];
  // quem já pagou tudo some da mesa (a comanda dele fecha); só fica um resumo pequeno
  const pagaram = dados ? pessoasQuePagaram(dados) : new Set<string>();
  const saiu = (nome: string | null) => !!nome && pagaram.has(nome.toLowerCase());
  const partes = todasPartes.filter((x) => !(comPagamento && saiu(x.nome)));
  const partesPagas = todasPartes.filter((x) => comPagamento && saiu(x.nome));
  const pedidosAbertos = (dados?.pedidos ?? [])
    .map((p) => ({ ...p, itens: agruparItens(p.itens.filter((i) => !(comPagamento && saiu(i.cliente)))) }))
    .filter((p) => p.itens.length);
  const temNomes = todasPartes.some((p) => p.nome !== null);
  const verPorPessoa = temNomes && porPessoa;

  const carregar = () => api<Conta>(`/api/app/mesas/${mesa.id}/conta`, "GET").then(setDados).catch((e) => setErro(e.message));
  useEffect(() => {
    carregar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mesa.id]);

  const [imprimindoNota, setImprimindoNota] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  /** manda a notinha (da mesa toda ou de uma pessoa) para a impressora da Cozinha */
  async function imprimirNota(cliente: string | null) {
    const k = cliente ?? "__mesa";
    setErro(null);
    setAviso(null);
    setImprimindoNota(k);
    try {
      await api(`/api/app/mesas/${mesa.id}/notinha`, "POST", { cliente });
      setAviso(`Notinha ${cliente ? `de ${cliente}` : "da mesa"} enviada para a impressora.`);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Erro ao imprimir");
    } finally {
      setImprimindoNota(null);
    }
  }

  async function estornar(id: string) {
    if (!confirm("Desfazer este pagamento?")) return;
    try {
      await api(`/api/app/pagamentos/${id}`, "DELETE");
      carregar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Erro");
    }
  }

  async function fechar() {
    if (!confirm(`Fechar a conta da ${mesa.nome}${dados ? ` no valor de ${preco(dados.total)}` : ""}?`)) return;
    setErro(null);
    setFechando(true);
    try {
      const r = await api<{ total: number }>(`/api/app/mesas/${mesa.id}/fechar`, "POST");
      setFechadaCom(r.total);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Erro");
    } finally {
      setFechando(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center sm:p-4">
      <div className="card flex max-h-[92dvh] w-full max-w-md flex-col rounded-b-none sm:rounded-b-[18px]">
        <header className="flex items-center gap-2 border-b border-pedra p-4">
          <Receipt className="h-5 w-5" />
          <p className="flex-1 text-lg font-extrabold">Conta · {mesa.nome}</p>
          <button onClick={fechadaCom !== null ? onFechada : onFechar} className="p-2" aria-label="Fechar"><X className="h-5 w-5" /></button>
        </header>
        {fechadaCom !== null ? (
          <div className="p-6 text-center">
            <p className="text-sm text-grafite">Conta fechada</p>
            <p className="mt-1 text-4xl font-extrabold">{preco(fechadaCom)}</p>
            <p className="mt-2 text-sm text-grafite">A mesa foi liberada.</p>
            <button onClick={onFechada} className="btn-escuro mt-5 w-full py-3">Concluir</button>
          </div>
        ) : !dados ? (
          <div className="flex justify-center p-10">{erro ? <p className="text-sm text-estado-vermelho">{erro}</p> : <Loader2 className="h-6 w-6 animate-spin" />}</div>
        ) : (
          <>
            <div className="flex-1 rolagem p-4">
              {!dados.pedidos.length && <p className="py-6 text-center text-sm text-grafite">Nenhum pedido nesta mesa ainda.</p>}
              {temNomes && (
                <div className="mb-2 grid grid-cols-2 gap-1 rounded-xl bg-papel p-1 text-sm font-bold">
                  <button onClick={() => setPorPessoa(true)} className={`flex items-center justify-center gap-1 rounded-lg py-2 ${verPorPessoa ? "bg-white shadow-suave" : "text-grafite"}`}><Users className="h-4 w-4" /> Por pessoa</button>
                  <button onClick={() => setPorPessoa(false)} className={`rounded-lg py-2 ${!verPorPessoa ? "bg-white shadow-suave" : "text-grafite"}`}>Por pedido</button>
                </div>
              )}
              {verPorPessoa && partes.map((x) => (
                <div key={x.nome ?? "__mesa"} className="mb-2 rounded-xl border border-pedra p-3">
                  <p className="flex items-baseline gap-2">
                    <span className="flex-1 text-base font-extrabold">{x.nome ?? "Mesa toda (sem nome)"}</span>
                    <span className="font-extrabold tabular-nums">{preco(x.total)}</span>
                  </p>
                  {x.itens.map((i, k) => (
                    <p key={k} className="flex gap-2 text-sm text-grafite">
                      <span className="font-bold tabular-nums">{i.quantidade}×</span>
                      <span className="flex-1">{i.nome}{i.observacao ? ` (${i.observacao})` : ""}</span>
                      <span className="tabular-nums">{preco(i.preco * i.quantidade)}</span>
                    </p>
                  ))}
                  {comPagamento && (
                    <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-pedra pt-2 text-sm">
                      {x.nome && (
                        <button onClick={() => imprimirNota(x.nome)} disabled={imprimindoNota !== null} className="btn-secundario px-3 py-2 text-sm" aria-label={`Imprimir conta de ${x.nome}`}>
                          {imprimindoNota === x.nome ? <Loader2 className="h-4 w-4 animate-spin" /> : <Printer className="h-4 w-4" />} Imprimir
                        </button>
                      )}
                      {x.pago > 0 && <span className="text-grafite">Pagou {preco(x.pago)}</span>}
                      {x.falta > 0 && dados.falta > 0 ? (
                        <button onClick={() => setCobrarDe({ nome: x.nome, valor: Math.min(x.falta, dados.falta) })} className="btn-escuro ml-auto px-4 py-2 text-sm">
                          <Wallet className="h-4 w-4" /> Receber {preco(Math.min(x.falta, dados.falta))}
                        </button>
                      ) : (
                        <span className="ml-auto font-bold text-estado-verde">Pago ✓</span>
                      )}
                    </div>
                  )}
                </div>
              ))}
              {partesPagas.length > 0 && (
                <p className="mb-2 rounded-xl bg-estado-verde/10 px-3 py-2 text-sm font-semibold text-estado-verde">
                  Já pagaram e fecharam: {partesPagas.map((x) => `${x.nome} (${preco(x.pago)})`).join(", ")}
                </p>
              )}
              {!verPorPessoa && pedidosAbertos.map((p) => (
                <div key={p.id} className="border-b border-pedra py-3 last:border-0">
                  <p className="mb-1 flex text-xs font-semibold text-grafite">
                    {new Date(p.criado_em).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}
                    <span className="ml-auto">{STATUS[p.status] ?? p.status}</span>
                  </p>
                  {p.itens.map((i, k) => (
                    <p key={k} className="flex gap-2 text-sm">
                      <span className="font-bold tabular-nums">{i.quantidade}×</span>
                      <span className="flex-1">{i.nome}{i.observacao ? <span className="text-grafite"> ({i.observacao})</span> : null}{i.cliente ? <span className="font-semibold text-areia-escura"> · {i.cliente}</span> : null}</span>
                      <span className="tabular-nums">{preco(i.preco * i.quantidade)}</span>
                    </p>
                  ))}
                </div>
              ))}
            </div>
            <footer className="space-y-2 border-t border-pedra p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
              <p className="flex items-baseline justify-between"><span className="font-semibold text-grafite">Total</span><span className="text-3xl font-extrabold tabular-nums">{preco(dados.total)}</span></p>
              {comPagamento && dados.pedidos.length > 0 && (
                <div className="rounded-xl bg-papel p-3 text-sm">
                  {dados.pagamentos.map((p) => (
                    <p key={p.id} className="flex items-center gap-2">
                      <span className="flex-1">{NOME_METODO[p.metodo]}{p.cliente ? ` · ${p.cliente}` : ""}{p.recebido ? ` (troco ${preco(p.recebido - p.valor)})` : ""}</span>
                      <span className="tabular-nums">{preco(p.valor)}</span>
                      <button onClick={() => estornar(p.id)} className="text-grafite" aria-label="Desfazer pagamento"><X className="h-3.5 w-3.5" /></button>
                    </p>
                  ))}
                  <p className={`mt-1 flex justify-between font-extrabold ${dados.falta > 0 ? "text-estado-vermelho" : "text-estado-verde"}`}>
                    <span>{dados.falta > 0 ? "Falta receber" : "Conta paga"}</span><span className="tabular-nums">{preco(dados.falta)}</span>
                  </p>
                </div>
              )}
              {erro && <p role="alert" className="text-sm font-semibold text-estado-vermelho">{erro}</p>}
              {aviso && <p className="text-sm font-semibold text-estado-verde">{aviso}</p>}
              {dados.pedidos.length > 0 && (
                <button onClick={() => imprimirNota(null)} disabled={imprimindoNota !== null} className="btn-secundario w-full py-3">
                  {imprimindoNota === "__mesa" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Printer className="h-4 w-4" />} Imprimir conta da mesa toda
                </button>
              )}
              <div className="grid grid-cols-2 gap-2">
                <button onClick={onNovoPedido} className="btn-secundario py-3"><Plus className="h-4 w-4" /> Novo pedido</button>
                {comPagamento && dados.falta > 0 ? (
                  <button onClick={() => setPagando(true)} className="btn-escuro py-3"><Wallet className="h-4 w-4" /> {temNomes ? "Receber tudo" : "Receber"}</button>
                ) : !dados.pedidos.length && onLiberar ? (
                  <button
                    onClick={async () => { if (confirm(`Liberar a ${mesa.nome}? O cliente foi embora sem consumir.`)) await onLiberar(); }}
                    className="btn-escuro py-3"
                  >
                    Liberar mesa
                  </button>
                ) : (
                  <button onClick={fechar} disabled={fechando || !dados.pedidos.length} className="btn-escuro py-3">{fechando && <Loader2 className="h-4 w-4 animate-spin" />} Fechar conta</button>
                )}
              </div>
              {cobrarDe && (
                <Pagamento
                  titulo={`${mesa.nome} · ${cobrarDe.nome ?? "Mesa toda"}`}
                  falta={cobrarDe.valor}
                  pix={pix}
                  txid={mesa.nome.replace(/\D/g, "") ? `MESA${mesa.nome.replace(/\D/g, "")}` : "MESA"}
                  onFechar={() => setCobrarDe(null)}
                  infinitepay={infinitepay ? { origem: "mesa", tableId: mesa.id, ...(cobrarDe.nome ? { cliente: cobrarDe.nome } : {}) } : null}
                  permiteDinheiro={permiteDinheiro}
                  onPago={() => { setCobrarDe(null); carregar(); }}
                  onConfirmar={async (p) => {
                    await api(`/api/app/mesas/${mesa.id}/pagamentos`, "POST", { pagamentos: [{ ...p, ...(cobrarDe.nome ? { cliente: cobrarDe.nome } : {}) }] });
                    setCobrarDe(null);
                    await carregar();
                  }}
                />
              )}
              {pagando && (
                <Pagamento
                  titulo={`Conta · ${mesa.nome}`}
                  falta={dados.falta}
                  pix={pix}
                  txid={mesa.nome.replace(/\D/g, "") ? `MESA${mesa.nome.replace(/\D/g, "")}` : "MESA"}
                  onFechar={() => setPagando(false)}
                  infinitepay={infinitepay ? { origem: "mesa", tableId: mesa.id } : null}
                  permiteDinheiro={permiteDinheiro}
                  onPago={() => { setPagando(false); carregar(); }}
                  onConfirmar={async (p) => {
                    await api(`/api/app/mesas/${mesa.id}/pagamentos`, "POST", { pagamentos: [p] });
                    setPagando(false);
                    await carregar();
                  }}
                />
              )}
            </footer>
          </>
        )}
      </div>
    </div>
  );
}

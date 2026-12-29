"use client";
// Comanda do garçom: escolhe os pratos da mesa, quantidade e observação, e envia para a cozinha.
// O preço mostrado é só referência: o total oficial é calculado no banco.
// Cada item pode ir no nome de uma pessoa da mesa: na hora da conta dá para cobrar cada um separado.
import { useEffect, useMemo, useRef, useState } from "react";
import { contaEmAberto } from "@/lib/pessoasPagas";
import { Loader2, Minus, Plus, Search, Send, UserPlus, Users, X } from "lucide-react";
import { preco } from "@/lib/format";
import { api, novaChave } from "./api";
import { nomeCurtoEspeto, opcoesEspeto, pedeEspeto, precoComEspeto } from "@/lib/espeto";

export type ProdutoComanda = { id: string; nome: string; preco: number; categoria_id: string | null; disponivel: boolean };
export type CategoriaComanda = { id: string; nome: string };

type Linha = { qtd: number; obs: string };
const SEP = "\u0001"; // chave = pessoa + SEP + produto (+ SEP + espetinho, na jantinha com espeto)

export function Comanda({
  mesa,
  categorias,
  produtos,
  onFechar,
  onEnviado,
}: {
  mesa: { id: string; nome: string };
  categorias: CategoriaComanda[];
  produtos: ProdutoComanda[];
  onFechar: () => void;
  onEnviado: () => void;
}) {
  const [itens, setItens] = useState<Record<string, Linha>>({});
  const [aba, setAba] = useState<string>("__todos");
  const [busca, setBusca] = useState("");
  const [obsAberta, setObsAberta] = useState<string | null>(null);
  const [obsGeral, setObsGeral] = useState("");
  const [enviando, setEnviando] = useState(false);
  // o mesmo envio tem sempre a mesma chave: se a internet cair e o garçom tocar de novo, não sai em dobro
  const chaveEnvio = useRef<string>(novaChave());
  const [erro, setErro] = useState<string | null>(null);
  const [pessoas, setPessoas] = useState<string[]>([]);
  const [pessoa, setPessoa] = useState(""); // sempre pedido de alguém: "" = ainda sem nome escolhido
  const [novoNome, setNovoNome] = useState<string | null>(""); // já abre pedindo o nome

  // nomes que já pediram nesta mesa
  useEffect(() => {
    api<{ pedidos: { itens: { cliente: string | null; quantidade: number; preco: number }[] }[]; pagamentos?: { valor: number; cliente: string | null }[] }>(`/api/app/mesas/${mesa.id}/conta`, "GET")
      .then((c) => {
        // quem já pagou tudo saiu da mesa: não aparece mais para escolher
        const aberta = contaEmAberto({ pedidos: c.pedidos, pagamentos: c.pagamentos ?? [] });
        const nomes = [...new Set(aberta.pedidos.flatMap((p) => p.itens.map((i) => i.cliente).filter((n): n is string => !!n)))];
        if (nomes.length) setPessoas((atual) => [...new Set([...nomes, ...atual])]);
      })
      .catch(() => {});
  }, [mesa.id]);

  function adicionarPessoa() {
    const n = (novoNome ?? "").trim().replace(/\s+/g, " ").slice(0, 30);
    setNovoNome(null);
    if (!n) return;
    const existente = pessoas.find((p) => p.toLowerCase() === n.toLowerCase());
    if (!existente) setPessoas((l) => [...l, n]);
    setPessoa(existente ?? n);
  }
  const chave = (id: string, espeto?: string) => `${pessoa}${SEP}${id}${espeto ? `${SEP}${espeto}` : ""}`;
  const [escolherEspeto, setEscolherEspeto] = useState<ProdutoComanda | null>(null);
  const espetos = useMemo(() => opcoesEspeto(produtos, categorias), [produtos, categorias]);
  const comEspeto = (p: ProdutoComanda) => pedeEspeto(p.nome) && espetos.length > 0;

  const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "");
  const lista = useMemo(
    () => produtos.filter((p) => (aba === "__todos" || p.categoria_id === aba) && (!busca || norm(p.nome).includes(norm(busca)))),
    [produtos, aba, busca],
  );
  const porId = new Map(produtos.map((p) => [p.id, p]));
  const escolhidos = Object.entries(itens).filter(([, l]) => l.qtd > 0).map(([k, l]) => {
    const [quem, id, espeto] = k.split(SEP);
    return { k, quem, id, espeto: espeto || undefined, ...l };
  });
  const precoDe = (id: string, espeto?: string) => {
    const p = porId.get(id)?.preco ?? 0;
    const e = espeto ? porId.get(espeto) : undefined;
    return e ? precoComEspeto(p, e, espetos) : p;
  };
  const total = escolhidos.reduce((s, e) => s + precoDe(e.id, e.espeto) * e.qtd, 0);
  const qtdDe = (quem: string) => escolhidos.filter((e) => e.quem === quem).reduce((s, e) => s + e.qtd, 0);
  const qtdTotal = escolhidos.reduce((s, e) => s + e.qtd, 0);

  function somar(id: string, d: number, espeto?: string) {
    if (!pessoa) {
      setErro("Primeiro digite o nome do cliente (ou escolha um nome) lá em cima.");
      setNovoNome((n) => n ?? "");
      return;
    }
    setErro(null);
    const k = chave(id, espeto);
    setItens((it) => {
      const atual = it[k] ?? { qtd: 0, obs: "" };
      const qtd = Math.max(0, Math.min(50, atual.qtd + d));
      return { ...it, [k]: { ...atual, qtd } };
    });
  }

  async function enviar() {
    setErro(null);
    setEnviando(true);
    try {
      await api("/api/app/pedidos", "POST", {
        table_id: mesa.id,
        itens: escolhidos.map((e) => ({ product_id: e.id, quantidade: e.qtd, ...(e.espeto ? { espeto_id: e.espeto } : {}), ...(e.obs.trim() ? { observacao: e.obs.trim() } : {}), ...(e.quem ? { cliente: e.quem } : {}) })),
        ...(obsGeral.trim() ? { observacao: obsGeral.trim() } : {}),
        chave: chaveEnvio.current,
      });
      chaveEnvio.current = novaChave();
      navigator.vibrate?.(80);
      onEnviado();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Erro ao enviar");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-papel">
      <header className="flex items-center gap-3 bg-carvao px-4 py-3 text-papel">
        <div className="flex-1">
          <p className="text-xs text-papel/60">Novo pedido</p>
          <p className="text-lg font-extrabold">{mesa.nome}</p>
        </div>
        <button onClick={onFechar} className="rounded-full p-2" aria-label="Fechar"><X className="h-5 w-5" /></button>
      </header>

      {/* Pra quem é: cada pessoa da mesa com sua conta */}
      <div className="border-b border-pedra bg-white px-4 py-2">
        <p className="mb-1 flex items-center gap-1 text-xs font-semibold text-grafite"><Users className="h-3.5 w-3.5" /> Pra quem é? {pessoa ? <span className="text-carvao">Pedindo para: <strong>{pessoa}</strong></span> : <span className="text-estado-vermelho">digite o nome do cliente</span>}</p>
        <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
          {novoNome === null ? (
            <button onClick={() => setNovoNome("")} className="flex shrink-0 items-center gap-1 rounded-full border border-dashed border-grafite/40 px-4 py-2 text-sm font-bold text-grafite">
              <UserPlus className="h-4 w-4" /> Pessoa
            </button>
          ) : (
            <form onSubmit={(e) => { e.preventDefault(); adicionarPessoa(); }} className="flex shrink-0 items-center gap-1">
              <input autoFocus value={novoNome} onChange={(e) => setNovoNome(e.target.value)} placeholder="Nome do cliente" maxLength={30} enterKeyHint="done" className="campo w-44 py-1.5" />
              <button type="submit" className="rounded-full bg-carvao px-3 py-2 text-sm font-bold text-papel">OK</button>
            </form>
          )}
          {pessoas.map((n) => {
            const q = qtdDe(n);
            return (
              <button key={n} onClick={() => { setPessoa(n); setNovoNome(null); setErro(null); }} className={`shrink-0 rounded-full px-4 py-2 text-sm font-bold ${pessoa === n ? "bg-areia text-carvao" : "bg-papel"}`}>
                {n}{q ? ` · ${q}` : ""}
              </button>
            );
          })}
        </div>
      </div>

      <div className="space-y-2 px-4 pt-3">
        <label className="relative block">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-grafite" />
          <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar prato..." className="campo pl-9" maxLength={60} />
        </label>
        <nav className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0">
          {[{ id: "__todos", nome: "Todos" }, ...categorias].map((c) => (
            <button key={c.id} onClick={() => setAba(c.id)} className={`shrink-0 rounded-full px-4 py-1.5 text-sm font-semibold ${aba === c.id ? "bg-carvao text-papel" : "bg-white shadow-suave"}`}>
              {c.nome}
            </button>
          ))}
        </nav>
      </div>

      <ul className="flex-1 space-y-2 rolagem px-4 py-3">
        {lista.map((p) => {
          if (comEspeto(p)) {
            // jantinha com espeto: cada espetinho escolhido vira uma linha
            const linhas = espetos.map((e) => ({ e, k: chave(p.id, e.id) })).filter(({ k }) => (itens[k]?.qtd ?? 0) > 0);
            return (
              <li key={p.id} className={`card p-3 ${p.disponivel ? "" : "opacity-50"}`}>
                <div className="flex items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="font-bold leading-snug">{p.nome}</p>
                    <p className="text-sm text-grafite">{p.disponivel ? `${preco(p.preco)} · escolha o espetinho` : "Esgotado"}</p>
                  </div>
                  {p.disponivel && (
                    <button onClick={() => (pessoa ? setEscolherEspeto(p) : somar(p.id, 0))} className="flex h-11 w-11 items-center justify-center rounded-xl bg-carvao text-papel" aria-label="Escolher espetinho"><Plus className="h-4 w-4" /></button>
                  )}
                </div>
                {linhas.map(({ e, k }) => {
                  const l = itens[k];
                  return (
                    <div key={k} className="mt-2 rounded-xl bg-papel p-2">
                      <div className="flex items-center gap-2">
                        <p className="min-w-0 flex-1 text-sm font-bold">Espeto: {nomeCurtoEspeto(e.nome)} <span className="font-normal text-grafite">· {preco(precoDe(p.id, e.id))}</span></p>
                        <button onClick={() => somar(p.id, -1, e.id)} className="flex h-10 w-10 items-center justify-center rounded-xl bg-pedra" aria-label="Menos"><Minus className="h-4 w-4" /></button>
                        <span className="w-7 text-center text-lg font-extrabold tabular-nums">{l.qtd}</span>
                        <button onClick={() => somar(p.id, 1, e.id)} className="flex h-10 w-10 items-center justify-center rounded-xl bg-carvao text-papel" aria-label="Mais"><Plus className="h-4 w-4" /></button>
                      </div>
                      {obsAberta === k || l.obs ? (
                        <input
                          autoFocus={obsAberta === k}
                          value={l.obs}
                          onChange={(ev) => setItens((it) => ({ ...it, [k]: { ...(it[k] ?? { qtd: 1 }), obs: ev.target.value } }))}
                          placeholder="Observação (ex.: sem cebola, ao ponto)"
                          maxLength={170}
                          className="campo mt-2 py-2"
                        />
                      ) : (
                        <button onClick={() => setObsAberta(k)} className="mt-1 text-xs font-semibold text-areia-escura">+ observação</button>
                      )}
                    </div>
                  );
                })}
              </li>
            );
          }
          const k = chave(p.id);
          const l = itens[k];
          const q = l?.qtd ?? 0;
          return (
            <li key={p.id} className={`card p-3 ${p.disponivel ? "" : "opacity-50"}`}>
              <div className="flex items-center gap-3">
                <div className="min-w-0 flex-1">
                  <p className="font-bold leading-snug">{p.nome}</p>
                  <p className="text-sm text-grafite">{p.disponivel ? preco(p.preco) : "Esgotado"}</p>
                </div>
                {p.disponivel && (
                  <div className="flex items-center gap-1">
                    {q > 0 && (
                      <>
                        <button onClick={() => somar(p.id, -1)} className="flex h-11 w-11 items-center justify-center rounded-xl bg-pedra" aria-label="Menos"><Minus className="h-4 w-4" /></button>
                        <span className="w-8 text-center text-lg font-extrabold tabular-nums">{q}</span>
                      </>
                    )}
                    <button onClick={() => somar(p.id, 1)} className="flex h-11 w-11 items-center justify-center rounded-xl bg-carvao text-papel" aria-label="Mais"><Plus className="h-4 w-4" /></button>
                  </div>
                )}
              </div>
              {q > 0 &&
                (obsAberta === k || l?.obs ? (
                  <input
                    autoFocus={obsAberta === k}
                    value={l?.obs ?? ""}
                    onChange={(e) => setItens((it) => ({ ...it, [k]: { ...(it[k] ?? { qtd: 1 }), obs: e.target.value } }))}
                    placeholder="Observação (ex.: sem cebola, ao ponto)"
                    maxLength={200}
                    className="campo mt-2 py-2"
                  />
                ) : (
                  <button onClick={() => setObsAberta(k)} className="mt-1 text-xs font-semibold text-areia-escura">+ observação</button>
                ))}
            </li>
          );
        })}
        {!lista.length && <li className="py-10 text-center text-sm text-grafite">Nenhum prato encontrado.</li>}
      </ul>

      <footer className="border-t border-pedra bg-white px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3">
        <input value={obsGeral} onChange={(e) => setObsGeral(e.target.value)} placeholder="Observação do pedido (opcional)" maxLength={200} className="campo mb-2 py-2" />
        {pessoas.length > 0 && qtdTotal > 0 && (
          <p className="mb-2 text-xs text-grafite">
            {pessoas.filter((n) => qtdDe(n)).map((n) => `${n}: ${qtdDe(n)}`).join(" · ")}
          </p>
        )}
        {erro && <p role="alert" className="mb-2 text-sm font-semibold text-estado-vermelho">{erro}</p>}
        <button onClick={enviar} disabled={!qtdTotal || enviando} className="btn-escuro w-full py-3.5 text-base">
          {enviando ? <Loader2 className="h-5 w-5 animate-spin" /> : <Send className="h-5 w-5" />}
          {qtdTotal ? `Enviar para a cozinha · ${qtdTotal} ${qtdTotal === 1 ? "item" : "itens"} · ${preco(total)}` : "Escolha os pratos"}
        </button>
      </footer>

      {escolherEspeto && (
        <div className="fixed inset-0 z-[60] flex items-end justify-center bg-carvao/50 sm:items-center" onClick={() => setEscolherEspeto(null)}>
          <div role="dialog" aria-label="Qual espetinho?" className="max-h-[80dvh] w-full max-w-md rolagem rounded-t-2xl bg-white p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:rounded-2xl" onClick={(ev) => ev.stopPropagation()}>
            <div className="mb-2 flex items-center gap-2">
              <p className="flex-1 text-lg font-extrabold">Qual espetinho? <span className="block text-sm font-normal text-grafite">{escolherEspeto.nome} · {pessoa}</span></p>
              <button onClick={() => setEscolherEspeto(null)} className="rounded-full p-2" aria-label="Fechar"><X className="h-5 w-5" /></button>
            </div>
            <ul className="space-y-2">
              {espetos.map((e) => (
                <li key={e.id}>
                  <button onClick={() => { somar(escolherEspeto.id, 1, e.id); setEscolherEspeto(null); }} className="flex w-full items-center gap-2 rounded-xl bg-papel px-4 py-3 text-left">
                    <span className="flex-1 font-bold">{nomeCurtoEspeto(e.nome)}</span>
                    <span className="text-sm text-grafite">{preco(precoDe(escolherEspeto.id, e.id))}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}

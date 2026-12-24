"use client";
// Estoque: cada item tem saldo, mínimo para avisar e os pratos que gastam ele.
// Baixa sozinho quando o pedido é lançado na mesa (ou a ficha é vendida). "Chegou" soma o que entrou,
// "Contei" acerta pelo que tem de verdade e mostra quanto faltou ou sobrou.
import { useEffect, useMemo, useState } from "react";
import { History, Loader2, PackagePlus, Pencil, Plus, Trash2, X } from "lucide-react";
import { api } from "./api";

type Item = { id: string; nome: string; unidade: string; saldo: number; minimo: number; contado_em: string | null; receita: { product_id: string; quantidade: number }[] };
type Mov = { item_id: string; tipo: string; qtd: number; saldo: number; obs: string | null; criado_em: string };
type Produto = { id: string; nome: string; categoria: string | null };

const fmt = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 3 });
const quando = (s: string) => new Date(s).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const TIPO: Record<string, string> = { inicio: "Começou com", entrada: "Chegou", venda: "Saiu (pedido)", devolucao: "Voltou (pedido corrigido)", contagem: "Contagem", perda: "Perda" };
const numero = (s: string | null) => {
  if (s === null) return null;
  const n = Number(s.replace(/\./g, "").replace(",", "."));
  return Number.isFinite(n) && n >= 0 ? n : NaN;
};

export function AdminEstoque({ inicial, movsIniciais, produtos }: { inicial: Item[]; movsIniciais: Mov[]; produtos: Produto[] }) {
  const [itens, setItens] = useState(inicial);
  const [movs, setMovs] = useState(movsIniciais);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [editando, setEditando] = useState<Item | "novo" | null>(null);
  const [historico, setHistorico] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  useEffect(() => {
    if (!aviso) return;
    const t = setTimeout(() => setAviso(null), 8000);
    return () => clearTimeout(t);
  }, [aviso]);
  const nomeProduto = useMemo(() => new Map(produtos.map((p) => [p.id, p.nome])), [produtos]);

  async function recarregar() {
    const r = await api<{ itens: Item[]; movs: Mov[] }>("/api/app/estoque", "GET");
    setItens(r.itens);
    setMovs(r.movs);
  }

  async function mover(i: Item, tipo: "entrada" | "contagem" | "perda") {
    const pergunta = tipo === "entrada" ? `Quanto chegou de ${i.nome}? (${i.unidade})` : tipo === "contagem" ? `Quanto tem de ${i.nome} agora, contando? (${i.unidade})` : `Quanto perdeu de ${i.nome}? (${i.unidade})`;
    const qtd = numero(prompt(pergunta));
    if (qtd === null) return;
    if (Number.isNaN(qtd)) return setErro("Digite só o número, por exemplo 12 ou 2,5.");
    setErro(null);
    setOcupado(i.id);
    try {
      const { saldo } = await api<{ saldo: number }>(`/api/app/estoque/${i.id}/mov`, "POST", { tipo, qtd });
      if (tipo === "contagem") {
        const dif = qtd - i.saldo;
        setAviso(dif === 0 ? `${i.nome}: contagem bateu (${fmt(qtd)} ${i.unidade}).` : dif < 0 ? `${i.nome}: faltaram ${fmt(-dif)} ${i.unidade} (o sistema esperava ${fmt(i.saldo)}).` : `${i.nome}: sobraram ${fmt(dif)} ${i.unidade} a mais do que o sistema esperava.`);
      } else setAviso(`${i.nome}: agora ${fmt(saldo)} ${i.unidade}.`);
      await recarregar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não deu certo.");
    } finally {
      setOcupado(null);
    }
  }

  async function apagar(i: Item) {
    if (!confirm(`Apagar ${i.nome} do estoque? O histórico dele some junto.`)) return;
    try {
      await api(`/api/app/estoque/${i.id}`, "DELETE");
      setItens((l) => l.filter((x) => x.id !== i.id));
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não deu para apagar.");
    }
  }

  const baixos = itens.filter((i) => i.saldo <= i.minimo);

  return (
    <main className="mx-auto max-w-4xl p-4 lg:p-8">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-extrabold tracking-tight">Estoque</h1>
        <button onClick={() => setEditando("novo")} className="btn-escuro ml-auto"><Plus className="h-4 w-4" /> Novo item</button>
      </div>
      <p className="mt-1 text-sm text-grafite">Baixa sozinho quando o pedido é lançado na mesa. Quando chegar mercadoria, toque em Chegou. Para conferir, toque em Contei.</p>
      {erro && <p role="alert" className="mt-3 rounded-xl bg-estado-vermelho/10 p-3 text-sm font-semibold text-estado-vermelho">{erro}</p>}
      {aviso && (
        <button onClick={() => setAviso(null)} className="mt-3 block w-full rounded-xl bg-estado-verde/10 p-3 text-left text-sm font-semibold text-estado-verde">{aviso}</button>
      )}
      {baixos.length > 0 && (
        <p className="mt-3 rounded-xl bg-estado-laranja/15 p-3 text-sm font-semibold text-estado-laranja">
          Acabando: {baixos.map((i) => `${i.nome} (${fmt(i.saldo)} ${i.unidade})`).join(", ")}
        </p>
      )}

      <ul className="mt-5 space-y-2">
        {itens.map((i) => {
          const baixo = i.saldo <= i.minimo;
          const meus = movs.filter((m) => m.item_id === i.id);
          const saiu7 = meus.filter((m) => m.tipo === "venda" && Date.parse(m.criado_em) > Date.now() - 7 * 86400_000).reduce((s, m) => s - m.qtd, 0);
          return (
            <li key={i.id} className="card p-4">
              <div className="flex flex-wrap items-center gap-3">
                <div className="min-w-0 flex-1">
                  <p className="font-bold">{i.nome}</p>
                  <p className="text-xs text-grafite">
                    Avisa com {fmt(i.minimo)} {i.unidade}
                    {saiu7 > 0 ? ` · saíram ${fmt(saiu7)} nos últimos 7 dias` : ""}
                    {i.contado_em ? ` · contado em ${quando(i.contado_em)}` : ""}
                  </p>
                  <p className="mt-1 text-xs text-grafite">
                    {i.receita.length ? `Gasta em: ${i.receita.map((r) => `${nomeProduto.get(r.product_id) ?? "prato apagado"}${r.quantidade !== 1 ? ` (${fmt(r.quantidade)})` : ""}`).join(", ")}` : "Nenhum prato marcado: não baixa sozinho."}
                  </p>
                </div>
                <p className={`text-2xl font-extrabold tabular-nums ${baixo ? "text-estado-vermelho" : ""}`}>{fmt(i.saldo)} <span className="text-sm font-bold text-grafite">{i.unidade}</span></p>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <button disabled={ocupado === i.id} onClick={() => mover(i, "entrada")} className="btn-primario px-3 py-2 text-sm"><PackagePlus className="h-4 w-4" /> Chegou</button>
                <button disabled={ocupado === i.id} onClick={() => mover(i, "contagem")} className="btn-secundario px-3 py-2 text-sm">Contei</button>
                <button disabled={ocupado === i.id} onClick={() => mover(i, "perda")} className="btn-secundario px-3 py-2 text-sm">Perda</button>
                <button onClick={() => setHistorico(historico === i.id ? null : i.id)} className="btn-secundario px-3 py-2 text-sm"><History className="h-4 w-4" /> Histórico</button>
                <button onClick={() => setEditando(i)} className="ml-auto p-2 text-grafite" aria-label="Editar"><Pencil className="h-4 w-4" /></button>
                <button onClick={() => apagar(i)} className="p-2 text-estado-vermelho" aria-label="Apagar"><Trash2 className="h-4 w-4" /></button>
                {ocupado === i.id && <Loader2 className="h-5 w-5 animate-spin self-center" />}
              </div>
              {historico === i.id && (
                <ul className="mt-3 max-h-64 rolagem divide-y divide-pedra rounded-xl bg-papel text-sm">
                  {meus.slice(0, 60).map((m, k) => (
                    <li key={k} className="flex gap-2 px-3 py-2">
                      <span className="w-24 shrink-0 text-grafite">{quando(m.criado_em)}</span>
                      <span className="flex-1">{TIPO[m.tipo] ?? m.tipo}{m.obs ? ` · ${m.obs}` : ""}</span>
                      <span className={`font-bold tabular-nums ${m.qtd < 0 ? "text-estado-vermelho" : "text-estado-verde"}`}>{m.qtd > 0 ? "+" : ""}{fmt(m.qtd)}</span>
                      <span className="w-14 text-right tabular-nums text-grafite">{fmt(m.saldo)}</span>
                    </li>
                  ))}
                  {!meus.length && <li className="px-3 py-2 text-grafite">Nada nos últimos 30 dias.</li>}
                </ul>
              )}
            </li>
          );
        })}
        {!itens.length && (
          <li className="rounded-2xl border-2 border-dashed border-pedra p-6 text-center text-sm text-grafite">
            Nenhum item ainda. Ex.: &quot;Espeto de carne&quot;, avisa com 10, gasta em Espetinho de carne e Jantinha.
          </li>
        )}
      </ul>

      {editando && (
        <FormItem
          item={editando === "novo" ? null : editando}
          produtos={produtos}
          onFechar={() => setEditando(null)}
          onSalvo={async () => { setEditando(null); await recarregar(); }}
        />
      )}
    </main>
  );
}

function FormItem({ item, produtos, onFechar, onSalvo }: { item: Item | null; produtos: Produto[]; onFechar: () => void; onSalvo: () => void }) {
  const [nome, setNome] = useState(item?.nome ?? "");
  const [unidade, setUnidade] = useState(item?.unidade ?? "un");
  const [minimo, setMinimo] = useState(item ? String(item.minimo).replace(".", ",") : "");
  const [inicial, setInicial] = useState("");
  const [receita, setReceita] = useState<Map<string, string>>(() => new Map((item?.receita ?? []).map((r) => [r.product_id, String(r.quantidade).replace(".", ",")])));
  const [busca, setBusca] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const lista = produtos.filter((p) => !busca || p.nome.toLowerCase().includes(busca.toLowerCase()) || receita.has(p.id));

  async function salvar() {
    const m = numero(minimo || "0");
    const ini = numero(inicial || "0");
    const rec = [...receita.entries()].map(([product_id, q]) => ({ product_id, quantidade: numero(q || "1") }));
    if (m === null || Number.isNaN(m) || ini === null || Number.isNaN(ini) || rec.some((r) => !r.quantidade || Number.isNaN(r.quantidade))) return setErro("Confira os números (ex.: 10 ou 2,5).");
    setSalvando(true);
    setErro(null);
    try {
      await api("/api/app/estoque", "POST", {
        id: item?.id ?? null, nome: nome.trim(), unidade: unidade.trim() || "un", minimo: m,
        ...(item ? {} : { saldo_inicial: ini }),
        receita: rec as { product_id: string; quantidade: number }[],
      });
      onSalvo();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não deu para salvar.");
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center sm:p-4">
      <div className="card max-h-[92dvh] w-full max-w-lg rolagem rounded-b-none p-5 pb-seguro sm:rounded-b-[18px] sm:pb-5">
        <div className="flex items-center">
          <h2 className="text-lg font-extrabold">{item ? "Editar item" : "Novo item"}</h2>
          <button onClick={onFechar} className="ml-auto p-2" aria-label="Fechar"><X className="h-5 w-5" /></button>
        </div>
        <label className="mt-3 block"><span className="rotulo">Nome</span><input value={nome} onChange={(e) => setNome(e.target.value)} maxLength={60} className="campo" placeholder="Ex.: Coca lata" /></label>
        <div className="mt-3 grid grid-cols-3 gap-2">
          <label><span className="rotulo">Unidade</span><input value={unidade} onChange={(e) => setUnidade(e.target.value)} maxLength={12} className="campo" placeholder="un, kg..." /></label>
          <label><span className="rotulo">Avisar com</span><input value={minimo} onChange={(e) => setMinimo(e.target.value)} inputMode="decimal" className="campo" placeholder="0" /></label>
          {!item && <label><span className="rotulo">Tem agora</span><input value={inicial} onChange={(e) => setInicial(e.target.value)} inputMode="decimal" className="campo" placeholder="0" /></label>}
        </div>
        <p className="rotulo mt-4">Pratos que gastam este item (quanto gasta cada um)</p>
        <input value={busca} onChange={(e) => setBusca(e.target.value)} className="campo" placeholder="Buscar prato" />
        <ul className="mt-2 max-h-60 rolagem divide-y divide-pedra rounded-xl bg-papel">
          {lista.map((p) => {
            const marcado = receita.has(p.id);
            return (
              <li key={p.id} className="flex items-center gap-2 px-3 py-2 text-sm">
                <label className="flex flex-1 items-center gap-2">
                  <input
                    type="checkbox"
                    checked={marcado}
                    onChange={(e) => setReceita((r) => { const n = new Map(r); if (e.target.checked) n.set(p.id, "1"); else n.delete(p.id); return n; })}
                  />
                  <span>{p.nome}{p.categoria ? <span className="text-grafite"> · {p.categoria}</span> : null}</span>
                </label>
                {marcado && (
                  <input
                    value={receita.get(p.id)}
                    onChange={(e) => setReceita((r) => new Map(r).set(p.id, e.target.value))}
                    inputMode="decimal"
                    className="w-16 rounded-lg border border-pedra bg-white px-2 py-1 text-right"
                    aria-label={`Quanto ${p.nome} gasta`}
                  />
                )}
              </li>
            );
          })}
        </ul>
        {erro && <p role="alert" className="mt-3 text-sm font-semibold text-estado-vermelho">{erro}</p>}
        <button disabled={salvando || nome.trim().length < 2} onClick={salvar} className="btn-primario mt-4 w-full">
          {salvando ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Salvar
        </button>
      </div>
    </div>
  );
}

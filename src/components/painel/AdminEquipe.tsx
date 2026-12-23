"use client";
import { useEffect, useState } from "react";
import { Check, KeyRound, Loader2, Pencil, Plus, X } from "lucide-react";
import type { Membership } from "@/lib/types";
import { api } from "./api";

const PAPEL: Record<string, { nome: string; faz: string }> = {
  dono: { nome: "Dono", faz: "Tudo, inclusive equipe e planos" },
  gerente: { nome: "Gerente", faz: "Atende mesas, anota pedidos, fecha conta, edita cardápio e mesas" },
  garcom: { nome: "Garçom", faz: "Atende mesas, anota pedidos, entrega e fecha conta" },
  cozinha: { nome: "Cozinha", faz: "Só a tela da cozinha: recebe pedidos e marca pronto" },
};

type Props = { iniciais: Membership[]; eu: string; slug: string; setores: boolean; areas: string[]; temCozinha: boolean };

export function AdminEquipe({ iniciais, eu, setores, areas, temCozinha }: Props) {
  const [lista, setLista] = useState(iniciais);
  useEffect(() => setLista(iniciais), [iniciais]); // dados novos do servidor
  const [novo, setNovo] = useState(false);
  const [editando, setEditando] = useState<Membership | null>(null);
  const [soPin, setSoPin] = useState<Membership | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [comEmail, setComEmail] = useState(false);

  async function tentar(fn: () => Promise<void>) {
    setErro(null);
    try {
      await fn();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Erro");
    }
  }

  const salvarEdicao = (m: Membership, campos: Partial<Membership>) =>
    tentar(async () => {
      await api(`/api/app/equipe/${m.id}`, "PATCH", campos);
      setLista((l) => l.map((x) => (x.id === m.id ? { ...x, ...campos } : x)));
    });

  async function criar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setSalvando(true);
    await tentar(async () => {
      const escolhidos = f.getAll("setores").map(String);
      const pin = String(f.get("pin") || "");
      const email = String(f.get("email") || "").trim();
      const senha = String(f.get("senha") || "");
      if (pin && !/^[0-9]{4,6}$/.test(pin)) throw new Error("O PIN precisa ter de 4 a 6 números.");
      if (!pin && !email) throw new Error("Coloque um PIN para a pessoa entrar.");
      const m = await api<Membership>("/api/app/equipe", "POST", {
        nome: f.get("nome"),
        ...(pin ? { pin } : {}),
        ...(email ? { email, senha } : {}),
        papel: f.get("papel"),
        ...(setores && escolhidos.length ? { setores: escolhidos } : {}),
      });
      setLista((l) => [...l, m]);
      setNovo(false);
      setComEmail(false);
    });
    setSalvando(false);
  }

  const papeisDisponiveis = (["garcom", "gerente", ...(temCozinha ? ["cozinha"] : [])] as const);

  return (
    <main className="mx-auto max-w-4xl p-4 lg:p-8">
      <div className="flex items-center gap-3">
        <h1 className="text-2xl font-extrabold tracking-tight">Equipe</h1>
        <button onClick={() => setNovo(true)} className="btn-escuro ml-auto"><Plus className="h-4 w-4" /> Novo funcionário</button>
      </div>
      {erro && <p role="alert" className="mt-3 rounded-xl bg-estado-vermelho/10 p-3 text-sm font-semibold text-estado-vermelho">{erro}</p>}

      <ul className="mt-5 space-y-2">
        {lista.map((m) => (
          <li key={m.id} className={`card flex flex-wrap items-center gap-3 p-4 ${m.ativo ? "" : "opacity-60"}`}>
            <div className="min-w-0 flex-1">
              <p className="font-bold">{m.nome}{m.user_id === eu ? " (você)" : ""}{!m.ativo ? " · desativado" : ""}</p>
              <p className="text-sm text-grafite">
                {PAPEL[m.papel]?.nome}
                {m.papel === "garcom" || m.papel === "gerente" ? ` · ${m.setores.length ? m.setores.join(", ") : "todos os setores"}` : ""}
              </p>
              <p className="text-xs text-grafite/80">{PAPEL[m.papel]?.faz}</p>
              <p className={`mt-1 inline-flex items-center gap-1 text-xs font-semibold ${m.tem_pin ? "text-estado-verde" : "text-estado-vermelho"}`}>
                <KeyRound className="h-3.5 w-3.5" />{" "}
                {m.tem_pin
                  ? m.papel === "dono" ? "Entra com PIN (por Gerente)" : "Entra com PIN"
                  : m.papel === "dono" || m.user_id === eu ? "Sem PIN: toque em Criar PIN" : "Sem PIN: toque em Editar para criar"}
              </p>
            </div>
            {(m.user_id === eu || m.papel === "dono") && (
              <button onClick={() => setSoPin(m)} className="btn-secundario px-3 py-1.5 text-xs"><KeyRound className="h-3.5 w-3.5" /> {m.tem_pin ? "Trocar PIN" : "Criar PIN"}</button>
            )}
            {m.user_id !== eu && m.papel !== "dono" && (
              <div className="flex flex-wrap gap-2">
                <button onClick={() => setEditando(m)} className="btn-secundario px-3 py-1.5 text-xs"><Pencil className="h-3.5 w-3.5" /> Editar / PIN</button>
                <button onClick={() => salvarEdicao(m, { ativo: !m.ativo })} className="btn px-3 py-1.5 text-xs text-grafite">{m.ativo ? "Desativar" : "Reativar"}</button>
              </div>
            )}
          </li>
        ))}
      </ul>

      {editando && (
        <EditarFuncionario
          m={editando}
          setores={setores}
          areas={areas}
          papeis={[...papeisDisponiveis]}
          onFechar={() => setEditando(null)}
          onSalvar={async (campos) => {
            await salvarEdicao(editando, campos);
            setEditando(null);
          }}
          onPin={async (pin) => {
            await api(`/api/app/equipe/${editando.id}`, "PATCH", { pin });
            setLista((l) => l.map((x) => (x.id === editando.id ? { ...x, tem_pin: !!pin } : x)));
            setEditando((e) => (e ? { ...e, tem_pin: !!pin } : e));
          }}
        />
      )}

      {soPin && (
        <SoPin
          m={soPin}
          voce={soPin.user_id === eu}
          onFechar={() => setSoPin(null)}
          onPin={async (pin) => {
            await api(`/api/app/equipe/${soPin.id}`, "PATCH", { pin });
            setLista((l) => l.map((x) => (x.id === soPin.id ? { ...x, tem_pin: !!pin } : x)));
            setSoPin((e) => (e ? { ...e, tem_pin: !!pin } : e));
          }}
        />
      )}

      {novo && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center sm:p-4">
          <form onSubmit={criar} className="card max-h-[95dvh] w-full max-w-md space-y-4 rolagem rounded-b-none p-5 pb-seguro sm:rounded-b-[18px] sm:pb-5" autoComplete="off">
            <div className="flex items-center">
              <h2 className="text-lg font-extrabold">Novo funcionário</h2>
              <button type="button" onClick={() => { setNovo(false); setComEmail(false); }} className="ml-auto p-2" aria-label="Fechar"><X className="h-5 w-5" /></button>
            </div>
            <div><label className="rotulo" htmlFor="n">Nome</label><input id="n" name="nome" required maxLength={60} className="campo" /></div>
            <div>
              <label className="rotulo" htmlFor="p">PIN para entrar (4 a 6 números)</label>
              <input id="p" name="pin" inputMode="numeric" pattern="[0-9]{4,6}" maxLength={6} required={!comEmail} autoComplete="off" className="campo text-center text-2xl tracking-[.5em]" />
              <p className="mt-1 text-xs text-grafite">Cada pessoa tem o seu. Ela abre o sistema, digita o PIN e pronto, não precisa de e-mail.</p>
            </div>
            {comEmail ? (
              <>
                <div><label className="rotulo" htmlFor="e">E-mail (opcional)</label><input id="e" name="email" type="email" required maxLength={120} className="campo" /></div>
                <div><label className="rotulo" htmlFor="s">Senha (mín. 10 caracteres)</label><input id="s" name="senha" type="password" required minLength={10} maxLength={72} autoComplete="new-password" className="campo" /></div>
              </>
            ) : (
              <button type="button" onClick={() => setComEmail(true)} className="text-xs font-semibold text-grafite underline">Entrar também com e-mail e senha (opcional)</button>
            )}
            <fieldset>
              <legend className="rotulo">Papel</legend>
              <div className="space-y-2">
                {papeisDisponiveis.map((p, i) => (
                  <label key={p} className="flex cursor-pointer gap-3 rounded-xl border border-pedra p-3 has-[:checked]:border-carvao has-[:checked]:bg-papel">
                    <input type="radio" name="papel" value={p} defaultChecked={i === 0} className="mt-1" />
                    <span><span className="block text-sm font-bold">{PAPEL[p].nome}</span><span className="text-xs text-grafite">{PAPEL[p].faz}</span></span>
                  </label>
                ))}
              </div>
            </fieldset>
            {setores && areas.length > 0 && (
              <fieldset>
                <legend className="rotulo">Setores (deixe tudo desmarcado para todos)</legend>
                <div className="flex flex-wrap gap-2">
                  {areas.map((a) => (
                    <label key={a} className="cursor-pointer rounded-full bg-papel px-3 py-1.5 text-sm font-semibold has-[:checked]:bg-carvao has-[:checked]:text-papel">
                      <input type="checkbox" name="setores" value={a} className="sr-only" /> {a}
                    </label>
                  ))}
                </div>
              </fieldset>
            )}
            <button disabled={salvando} className="btn-escuro w-full py-3">{salvando && <Loader2 className="h-4 w-4 animate-spin" />} Criar acesso</button>
          </form>
        </div>
      )}
    </main>
  );
}

function EditarFuncionario({
  m,
  setores,
  areas,
  papeis,
  onFechar,
  onSalvar,
  onPin,
}: {
  m: Membership;
  setores: boolean;
  areas: string[];
  papeis: string[];
  onFechar: () => void;
  onSalvar: (campos: Partial<Membership>) => Promise<void>;
  onPin: (pin: string | null) => Promise<void>;
}) {
  const [nome, setNome] = useState(m.nome);
  const [papel, setPapel] = useState(m.papel);
  const [sel, setSel] = useState<string[]>(m.setores);
  const [salvando, setSalvando] = useState(false);
  const [pin, setPin] = useState("");
  const [pinMsg, setPinMsg] = useState<string | null>(null);
  const [salvandoPin, setSalvandoPin] = useState(false);
  const todos = sel.length === 0;

  async function trocarPin(novo: string | null) {
    if (novo !== null && !/^[0-9]{4,6}$/.test(novo)) {
      setPinMsg("O PIN precisa ter de 4 a 6 números.");
      return;
    }
    setSalvandoPin(true);
    setPinMsg(null);
    try {
      await onPin(novo);
      setPin("");
      setPinMsg(novo ? "PIN salvo. Já vale no próximo login." : "PIN tirado. A pessoa não entra mais por PIN.");
    } catch (e) {
      setPinMsg(e instanceof Error ? e.message : "Não deu para salvar o PIN.");
    } finally {
      setSalvandoPin(false);
    }
  }

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    setSalvando(true);
    await onSalvar({
      ...(nome.trim() !== m.nome ? { nome: nome.trim() } : {}),
      ...(papel !== m.papel ? { papel } : {}),
      ...(setores ? { setores: sel } : {}),
    });
    setSalvando(false);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center sm:p-4">
      <form onSubmit={salvar} className="card max-h-[95dvh] w-full max-w-md space-y-4 rolagem rounded-b-none p-5 pb-seguro sm:rounded-b-[18px] sm:pb-5">
        <div className="flex items-center">
          <h2 className="text-lg font-extrabold">Editar {m.nome}</h2>
          <button type="button" onClick={onFechar} className="ml-auto p-2" aria-label="Fechar"><X className="h-5 w-5" /></button>
        </div>
        <div>
          <label className="rotulo" htmlFor="en">Nome</label>
          <input id="en" value={nome} onChange={(e) => setNome(e.target.value)} required maxLength={60} className="campo" />
        </div>
        <div className="rounded-xl border border-pedra p-3">
          <label className="rotulo" htmlFor="epin">{m.tem_pin ? "Trocar o PIN" : "Criar PIN"}</label>
          <div className="flex gap-2">
            <input
              id="epin"
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/[^0-9]/g, "").slice(0, 6))}
              inputMode="numeric"
              maxLength={6}
              autoComplete="off"
              placeholder="4 a 6 números"
              className="campo flex-1 text-center text-xl tracking-[.4em]"
            />
            <button type="button" disabled={salvandoPin || pin.length < 4} onClick={() => trocarPin(pin)} className="btn-escuro px-4">
              {salvandoPin ? <Loader2 className="h-4 w-4 animate-spin" /> : "Salvar PIN"}
            </button>
          </div>
          <p className="mt-1 text-xs text-grafite">{m.tem_pin ? "O PIN antigo para de valer na hora." : "Sem PIN, essa pessoa não consegue entrar pelo celular."}</p>
          {m.tem_pin && (
            <button type="button" disabled={salvandoPin} onClick={() => trocarPin(null)} className="mt-2 text-xs font-semibold text-estado-vermelho underline">Tirar o PIN</button>
          )}
          {pinMsg && <p role="status" className="mt-2 text-xs font-semibold">{pinMsg}</p>}
        </div>
        <fieldset>
          <legend className="rotulo">Papel</legend>
          <div className="space-y-2">
            {papeis.map((p) => (
              <label key={p} className={`flex cursor-pointer gap-3 rounded-xl border p-3 ${papel === p ? "border-carvao bg-papel" : "border-pedra"}`}>
                <input type="radio" checked={papel === p} onChange={() => setPapel(p as Membership["papel"])} className="mt-1" />
                <span><span className="block text-sm font-bold">{PAPEL[p].nome}</span><span className="text-xs text-grafite">{PAPEL[p].faz}</span></span>
              </label>
            ))}
          </div>
        </fieldset>
        {setores && (papel === "garcom" || papel === "gerente") && (
          <fieldset>
            <legend className="rotulo">Setores que aparecem primeiro no painel</legend>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => setSel([])} className={`flex items-center gap-1 rounded-full px-3 py-1.5 text-sm font-semibold ${todos ? "bg-carvao text-papel" : "bg-papel"}`}>
                {todos && <Check className="h-3.5 w-3.5" />} Todos os setores
              </button>
              {areas.map((a) => {
                const on = sel.includes(a);
                return (
                  <button
                    type="button"
                    key={a}
                    onClick={() => setSel((s) => (on ? s.filter((x) => x !== a) : [...s, a]))}
                    className={`flex items-center gap-1 rounded-full px-3 py-1.5 text-sm font-semibold ${on ? "bg-carvao text-papel" : "bg-papel"}`}
                  >
                    {on && <Check className="h-3.5 w-3.5" />} {a}
                  </button>
                );
              })}
            </div>
            <p className="mt-2 text-xs text-grafite">O garçom atende qualquer mesa. O setor só define o que ele vê primeiro.</p>
          </fieldset>
        )}
        <button disabled={salvando || !nome.trim()} className="btn-escuro w-full py-3">{salvando && <Loader2 className="h-4 w-4 animate-spin" />} Salvar</button>
      </form>
    </div>
  );
}

/** PIN do dono (ou o seu): só criar, trocar ou tirar o PIN, sem mexer em papel ou acesso. */
function SoPin({ m, voce, onFechar, onPin }: { m: Membership; voce: boolean; onFechar: () => void; onPin: (pin: string | null) => Promise<void> }) {
  const [pin, setPin] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  async function trocar(novo: string | null) {
    if (novo !== null && !/^[0-9]{4,6}$/.test(novo)) {
      setMsg("O PIN precisa ter de 4 a 6 números.");
      return;
    }
    setSalvando(true);
    setMsg(null);
    try {
      await onPin(novo);
      setPin("");
      setMsg(novo ? "PIN salvo. Para entrar, escolha Gerente e digite este PIN." : "PIN tirado.");
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Não deu para salvar o PIN.");
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center sm:p-4">
      <div className="card w-full max-w-md space-y-4 rounded-b-none p-5 pb-seguro sm:rounded-b-[18px] sm:pb-5">
        <div className="flex items-center">
          <h2 className="text-lg font-extrabold">{voce ? "Seu PIN" : `PIN de ${m.nome}`}</h2>
          <button type="button" onClick={onFechar} className="ml-auto p-2" aria-label="Fechar"><X className="h-5 w-5" /></button>
        </div>
        <div className="rounded-xl border border-pedra p-3">
          <label className="rotulo" htmlFor="spin">{m.tem_pin ? "Trocar o PIN" : "Criar PIN"}</label>
          <div className="flex gap-2">
            <input
              id="spin"
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/[^0-9]/g, "").slice(0, 6))}
              inputMode="numeric"
              maxLength={6}
              autoComplete="off"
              placeholder="4 a 6 números"
              className="campo flex-1 text-center text-xl tracking-[.4em]"
            />
            <button type="button" disabled={salvando || pin.length < 4} onClick={() => trocar(pin)} className="btn-escuro px-4">
              {salvando ? <Loader2 className="h-4 w-4 animate-spin" /> : "Salvar PIN"}
            </button>
          </div>
          <p className="mt-1 text-xs text-grafite">{m.papel === "dono" ? "O dono entra escolhendo Gerente na tela de entrar." : "Escolha a sua função na tela de entrar e digite o PIN."}</p>
          {m.tem_pin && (
            <button type="button" disabled={salvando} onClick={() => trocar(null)} className="mt-2 text-xs font-semibold text-estado-vermelho underline">Tirar o PIN</button>
          )}
          {msg && <p role="status" className="mt-2 text-xs font-semibold">{msg}</p>}
        </div>
      </div>
    </div>
  );
}

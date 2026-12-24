"use client";
// Notas fiscais (NFC-e): lista das contas fechadas com "Emitir nota" e a configuração que o contador passa.
// Enquanto a emissora não estiver ligada e testada, nenhuma nota sai de verdade.
import { useState } from "react";
import { FileText, Loader2, Lock, X } from "lucide-react";
import { preco } from "@/lib/format";
import { api } from "./api";

type Conta = { id: string; mesa: string; quando: string; total: number };
type Config = {
  cnpj?: string | null; inscricao_estadual?: string | null; razao_social?: string | null; regime?: string | null;
  serie?: number | null; proximo_numero?: number | null; csc_id?: string | null; ambiente?: string; ligada?: boolean; csc_guardado?: boolean;
};

const REGIMES = [
  { id: "simples", nome: "Simples Nacional" },
  { id: "mei", nome: "MEI" },
  { id: "simples_excesso", nome: "Simples (excesso de sublimite)" },
  { id: "normal", nome: "Regime normal" },
];

export function NotasFiscais({ contas, config }: { contas: Conta[]; config: Config | null }) {
  const [cfg, setCfg] = useState<Config | null>(config);
  const [abrindo, setAbrindo] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const ligada = !!cfg?.ligada;

  return (
    <main className="mx-auto max-w-4xl p-4 lg:p-8">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-extrabold tracking-tight">Notas fiscais</h1>
        <button onClick={() => setAbrindo(true)} className="btn-secundario ml-auto"><Lock className="h-4 w-4" /> Configuração da nota</button>
      </div>
      {!ligada && (
        <p className="mt-3 rounded-xl bg-estado-laranja/15 p-3 text-sm font-semibold text-estado-laranja">
          Aguardando dados do contador. Falta o certificado digital A1, o credenciamento na SEFAZ e o CSC. Até lá, nenhuma nota sai de verdade.
        </p>
      )}
      {aviso && <button onClick={() => setAviso(null)} className="mt-3 block w-full rounded-xl bg-papel p-3 text-left text-sm font-semibold">{aviso}</button>}

      <h2 className="mb-2 mt-6 text-sm font-bold uppercase tracking-wider text-grafite">Contas fechadas · 30 dias ({contas.length})</h2>
      <ul className="space-y-2">
        {contas.map((c) => (
          <li key={c.id} className="card flex items-center gap-3 p-3">
            <FileText className="h-5 w-5 shrink-0 text-grafite" />
            <div className="min-w-0 flex-1">
              <p className="font-bold">{c.mesa}</p>
              <p className="text-xs text-grafite">{new Date(c.quando).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</p>
            </div>
            <p className="font-bold tabular-nums">{preco(c.total)}</p>
            <button
              onClick={() => setAviso(ligada ? "A emissão está sendo ligada. Fale com a Queiroz Gestão." : "A nota ainda não sai: falta o contador passar os dados.")}
              className={`rounded-xl px-3 py-2 text-sm font-bold ${ligada ? "bg-carvao text-papel" : "bg-papel text-grafite"}`}
            >
              Emitir nota
            </button>
          </li>
        ))}
        {!contas.length && <li className="rounded-2xl border-2 border-dashed border-pedra p-6 text-center text-sm text-grafite">Nenhuma conta fechada nos últimos 30 dias.</li>}
      </ul>

      {abrindo && <FormConfig inicial={cfg} onFechar={() => setAbrindo(false)} onSalvo={(c) => { setCfg(c); setAbrindo(false); setAviso("Configuração guardada."); }} />}
    </main>
  );
}

function FormConfig({ inicial, onFechar, onSalvo }: { inicial: Config | null; onFechar: () => void; onSalvo: (c: Config) => void }) {
  const [f, setF] = useState({
    cnpj: inicial?.cnpj ?? "", inscricao_estadual: inicial?.inscricao_estadual ?? "", razao_social: inicial?.razao_social ?? "",
    regime: inicial?.regime ?? "simples", serie: inicial?.serie ? String(inicial.serie) : "1", proximo_numero: inicial?.proximo_numero ? String(inicial.proximo_numero) : "1",
    csc_id: inicial?.csc_id ?? "", csc: "", ambiente: inicial?.ambiente ?? "homologacao",
  });
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const campo = (k: keyof typeof f) => ({ value: f[k], onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF((x) => ({ ...x, [k]: e.target.value })) });
  const vazio = (s: string) => (s.trim() ? s.trim() : null);

  async function salvar() {
    setSalvando(true);
    setErro(null);
    try {
      const corpo = {
        cnpj: vazio(f.cnpj.replace(/\D/g, "")), inscricao_estadual: vazio(f.inscricao_estadual), razao_social: vazio(f.razao_social),
        regime: (f.regime || null) as string | null, serie: f.serie ? Number(f.serie) : null, proximo_numero: f.proximo_numero ? Number(f.proximo_numero) : null,
        csc_id: vazio(f.csc_id), ...(f.csc.trim() ? { csc: f.csc.trim() } : {}), ambiente: f.ambiente,
      };
      await api("/api/app/notas", "PUT", corpo);
      const { csc: _fora, ...resto } = corpo as typeof corpo & { csc?: string };
      void _fora;
      onSalvo({ ...resto, ligada: false, csc_guardado: !!f.csc.trim() || !!inicial?.csc_guardado });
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
          <h2 className="text-lg font-extrabold">Configuração da nota</h2>
          <button onClick={onFechar} className="ml-auto p-2" aria-label="Fechar"><X className="h-5 w-5" /></button>
        </div>
        <p className="mt-1 text-sm text-grafite">Quem passa esses dados é o contador. O certificado A1 não fica aqui: ele vai direto para a emissora.</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label><span className="rotulo">CNPJ</span><input {...campo("cnpj")} inputMode="numeric" className="campo" /></label>
          <label><span className="rotulo">Inscrição estadual</span><input {...campo("inscricao_estadual")} className="campo" /></label>
          <label className="sm:col-span-2"><span className="rotulo">Razão social</span><input {...campo("razao_social")} className="campo" /></label>
          <label><span className="rotulo">Regime</span>
            <select {...campo("regime")} className="campo">{REGIMES.map((r) => <option key={r.id} value={r.id}>{r.nome}</option>)}</select>
          </label>
          <label><span className="rotulo">Ambiente</span>
            <select {...campo("ambiente")} className="campo"><option value="homologacao">Teste (homologação)</option><option value="producao">Valendo (produção)</option></select>
          </label>
          <label><span className="rotulo">Série</span><input {...campo("serie")} inputMode="numeric" className="campo" /></label>
          <label><span className="rotulo">Próximo número</span><input {...campo("proximo_numero")} inputMode="numeric" className="campo" /></label>
          <label><span className="rotulo">ID do CSC</span><input {...campo("csc_id")} inputMode="numeric" className="campo" /></label>
          <label><span className="rotulo">CSC (código)</span><input {...campo("csc")} type="password" autoComplete="off" placeholder={inicial?.csc_guardado ? "Guardado (deixe vazio para manter)" : ""} className="campo" /></label>
        </div>
        {erro && <p role="alert" className="mt-3 text-sm font-semibold text-estado-vermelho">{erro}</p>}
        <button disabled={salvando} onClick={salvar} className="btn-primario mt-4 w-full">{salvando && <Loader2 className="h-4 w-4 animate-spin" />} Guardar</button>
      </div>
    </div>
  );
}

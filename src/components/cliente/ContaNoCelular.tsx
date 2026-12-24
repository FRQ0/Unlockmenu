"use client";
// "Ver minha conta": o cliente acompanha no celular o que foi lançado na mesa, separado por pessoa.
// Só olhar: os pedidos continuam passando pelo garçom.
import { useEffect, useState } from "react";
import { Loader2, X } from "lucide-react";
import { preco } from "@/lib/format";

type Conta = { mesa: string; pessoas: { nome: string; itens: { nome: string; quantidade: number; valor: number }[]; total: number }[]; total: number; pago: number; falta: number };

export function ContaNoCelular({ slug, token, onFechar }: { slug: string; token: string; onFechar: () => void }) {
  const [conta, setConta] = useState<Conta | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    let vivo = true;
    const ler = () =>
      fetch(`/api/public/conta?slug=${encodeURIComponent(slug)}&token=${encodeURIComponent(token)}`, { cache: "no-store" })
        .then(async (r) => {
          if (!r.ok) throw new Error(((await r.json().catch(() => ({}))) as { error?: string }).error ?? "Não deu para abrir a conta agora.");
          return r.json() as Promise<Conta>;
        })
        .then((c) => vivo && (setConta(c), setErro(null)))
        .catch((e: Error) => vivo && setErro(e.message));
    ler();
    const t = setInterval(() => document.visibilityState === "visible" && ler(), 15_000);
    return () => { vivo = false; clearInterval(t); };
  }, [slug, token]);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center sm:p-4" onClick={onFechar}>
      <div className="card max-h-[88dvh] w-full max-w-md rolagem rounded-b-none p-5 pb-seguro sm:rounded-b-[18px] sm:pb-5" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center">
          <h2 className="text-lg font-extrabold">Conta{conta ? ` · ${conta.mesa}` : ""}</h2>
          <button onClick={onFechar} className="ml-auto p-2" aria-label="Fechar"><X className="h-5 w-5" /></button>
        </div>
        {!conta && !erro && <Loader2 className="mx-auto my-8 h-6 w-6 animate-spin" />}
        {erro && <p role="alert" className="mt-3 text-sm font-semibold text-estado-vermelho">{erro}</p>}
        {conta && !conta.pessoas.length && <p className="mt-4 text-sm text-grafite">Ainda não tem nada lançado nesta mesa. Para pedir, é só chamar o garçom.</p>}
        {conta?.pessoas.map((g) => (
          <section key={g.nome} className="mt-4">
            <p className="flex text-sm font-bold"><span className="flex-1">{g.nome}</span><span className="tabular-nums">{preco(g.total)}</span></p>
            <ul className="mt-1 space-y-1 text-sm text-grafite">
              {g.itens.map((i, k) => (
                <li key={k} className="flex gap-2"><span className="font-semibold">{i.quantidade}×</span><span className="flex-1">{i.nome}</span><span className="tabular-nums">{preco(i.valor)}</span></li>
              ))}
            </ul>
          </section>
        ))}
        {conta && conta.pessoas.length > 0 && (
          <div className="mt-4 border-t border-pedra pt-3 text-sm">
            <p className="flex text-base font-extrabold"><span className="flex-1">Total da mesa</span><span className="tabular-nums">{preco(conta.total)}</span></p>
            {conta.pago > 0 && (
              <>
                <p className="flex"><span className="flex-1">Já pago</span><span className="tabular-nums">{preco(conta.pago)}</span></p>
                <p className="flex font-bold"><span className="flex-1">Falta pagar</span><span className="tabular-nums">{preco(conta.falta)}</span></p>
              </>
            )}
            <p className="mt-3 text-xs text-grafite">Os pedidos são feitos com o garçom. Viu algo errado? É só chamar.</p>
          </div>
        )}
      </div>
    </div>
  );
}

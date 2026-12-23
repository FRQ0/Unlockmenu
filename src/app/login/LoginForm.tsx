"use client";
import Script from "next/script";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { BellRing, ChartColumn, ChefHat, Loader2 } from "lucide-react";
import { FUNCOES } from "@/lib/pinEquipe";

declare global {
  interface Window {
    turnstile?: { render: (el: HTMLElement, o: Record<string, unknown>) => string; reset: (id?: string) => void };
  }
}

// O jeito normal é o PIN: cada garçom digita o seu e pronto. E-mail fica escondido para o dono.
export function LoginForm({ nonce, next, slug, siteKey }: { nonce?: string; next?: string; slug?: string; siteKey: string }) {
  const router = useRouter();
  const [aba, setAba] = useState<"pin" | "email">("pin");
  const [pin, setPin] = useState("");
  const [funcao, setFuncao] = useState<(typeof FUNCOES)[number] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [token, setToken] = useState<string>("");
  const caixa = useRef<HTMLDivElement>(null);
  const widget = useRef<string | null>(null);

  function renderTurnstile() {
    if (!siteKey || !caixa.current || !window.turnstile || widget.current) return;
    widget.current = window.turnstile.render(caixa.current, { sitekey: siteKey, callback: (t: string) => setToken(t), "expired-callback": () => setToken("") });
  }
  useEffect(renderTurnstile);

  function trocarAba(a: "pin" | "email") {
    setAba(a);
    setErro(null);
    // o Turnstile fica no mesmo lugar nas duas abas; recria se a caixa mudou
    widget.current = null;
    setToken("");
  }

  async function entrar(body: Record<string, unknown>, url: string) {
    setErro(null);
    setCarregando(true);
    try {
      const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "Não foi possível entrar.");
      router.replace(j.next || "/app");
      router.refresh();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível entrar.");
      setPin("");
      if (widget.current) window.turnstile?.reset(widget.current);
      setToken("");
      setCarregando(false);
    }
  }

  function enviarEmail(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    entrar({ email: f.get("email"), senha: f.get("senha"), site: f.get("site") || undefined, next, turnstile: token || undefined }, "/api/auth/login");
  }

  function enviarPin(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const casa = slug || String(f.get("slug") || "").trim().toLowerCase();
    if (pin.length < 4) return setErro("Digite o seu PIN.");
    if (!funcao) return setErro("Escolha se você é garçom, gerente ou cozinha.");
    entrar({ slug: casa, pin, papel: funcao.papel, turnstile: token || undefined }, "/api/auth/pin");
  }

  const tecla = (d: string) => setPin((p) => (p.length < 6 ? p + d : p));
  const precisaRobo = !!siteKey && !token;

  return (
    <div className="card p-6">
      {siteKey && <Script src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit" nonce={nonce} onLoad={renderTurnstile} />}

      {aba === "pin" && !funcao ? (
        <div className="space-y-3">
          <h1 className="text-center text-lg font-extrabold">Você é...</h1>
          {FUNCOES.map((f) => {
            const Icone = f.papel === "garcom" ? BellRing : f.papel === "gerente" ? ChartColumn : ChefHat;
            return (
              <button key={f.papel} type="button" onClick={() => { setFuncao(f); setErro(null); }} className="flex w-full items-center gap-3 rounded-xl bg-papel px-4 py-4 text-left text-xl font-bold active:bg-pedra">
                <Icone className="h-6 w-6" /> {f.nome}
              </button>
            );
          })}
          <button type="button" onClick={() => trocarAba("email")} className="block w-full pt-2 text-center text-xs font-semibold text-grafite underline">Entrar com e-mail e senha</button>
        </div>
      ) : aba === "pin" && funcao ? (
        <form onSubmit={enviarPin} className="space-y-4" autoComplete="off">
          <div className="flex items-center justify-between">
            <h1 className="text-lg font-extrabold">{funcao.nome}: digite o seu PIN</h1>
            <button type="button" onClick={() => { setFuncao(null); setPin(""); setErro(null); }} className="text-xs font-semibold text-grafite underline">Trocar</button>
          </div>
          {!slug && (
            <div>
              <label className="rotulo" htmlFor="slug">Código do estabelecimento</label>
              <input id="slug" name="slug" required pattern="[a-z0-9-]{3,40}" placeholder="ex.: espetaria-do-fabinho" className="campo" autoCapitalize="none" />
            </div>
          )}
          {/* não é type="password" para o navegador não oferecer salvar o PIN */}
          <input
            aria-label="PIN"
            value={pin}
            onChange={(e) => setPin(e.target.value.replace(/[^0-9]/g, "").slice(0, 6))}
            inputMode="numeric"
            autoComplete="off"
            maxLength={6}
            className="campo text-center text-3xl tracking-[.6em] [-webkit-text-security:disc]"
            type="text"
          />
          <div className="grid grid-cols-3 gap-2">
            {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => (
              <button key={d} type="button" onClick={() => tecla(d)} className="rounded-xl bg-papel py-4 text-2xl font-bold active:bg-pedra">{d}</button>
            ))}
            <button type="button" onClick={() => setPin("")} className="rounded-xl py-4 text-sm font-semibold text-grafite">Limpar</button>
            <button type="button" onClick={() => tecla("0")} className="rounded-xl bg-papel py-4 text-2xl font-bold active:bg-pedra">0</button>
            <button type="button" onClick={() => setPin((p) => p.slice(0, -1))} className="rounded-xl py-4 text-sm font-semibold text-grafite">Apagar</button>
          </div>
          <div ref={caixa} />
          {erro && <p role="alert" className="text-center text-sm font-semibold text-estado-vermelho">{erro}</p>}
          <button disabled={carregando || pin.length < 4 || precisaRobo} className="btn-escuro w-full py-4 text-lg">
            {carregando && <Loader2 className="h-5 w-5 animate-spin" />} Entrar
          </button>
          <p className="text-center text-xs text-grafite">Você entra uma vez e o celular fica conectado.</p>
        </form>
      ) : (
        <form onSubmit={enviarEmail} className="space-y-4" autoComplete="on">
          <div>
            <label className="rotulo" htmlFor="email">E-mail</label>
            <input id="email" name="email" type="email" required maxLength={120} autoComplete="username" className="campo" />
          </div>
          <div>
            <label className="rotulo" htmlFor="senha">Senha</label>
            <input id="senha" name="senha" type="password" required maxLength={72} autoComplete="current-password" className="campo" />
          </div>
          {/* honeypot: invisível para pessoas */}
          <input name="site" tabIndex={-1} autoComplete="off" aria-hidden className="absolute -left-[9999px] h-0 w-0 opacity-0" />
          <div ref={caixa} />
          {erro && <p role="alert" className="text-sm font-semibold text-estado-vermelho">{erro}</p>}
          <button disabled={carregando || precisaRobo} className="btn-escuro w-full py-3">
            {carregando && <Loader2 className="h-4 w-4 animate-spin" />} Entrar
          </button>
          <button type="button" onClick={() => trocarAba("pin")} className="block w-full text-center text-xs font-semibold text-grafite underline">Voltar para o PIN</button>
        </form>
      )}
    </div>
  );
}

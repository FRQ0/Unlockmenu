"use client";
// Cliente do navegador só para o tempo real dos painéis.
// Usa só o pacote do tempo real (sem login, banco e arquivos do supabase-js inteiro):
// o painel baixa bem menos código e abre mais rápido. Não guarda sessão: recebe um
// access token curto do servidor (/api/app/realtime-token).
import { RealtimeClient } from "@supabase/realtime-js";

let cached: RealtimeClient | null = null;

export function realtimeClient(): RealtimeClient {
  if (!cached) {
    const url = new URL("realtime/v1", process.env.NEXT_PUBLIC_SUPABASE_URL!);
    url.protocol = url.protocol.replace("http", "ws");
    cached = new RealtimeClient(url.href, { params: { apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY! } });
  }
  return cached;
}

export async function autenticarRealtime(): Promise<string | null> {
  const r = await fetch("/api/app/realtime-token", { cache: "no-store" });
  if (!r.ok) return null;
  const { token } = (await r.json()) as { token: string };
  await realtimeClient().setAuth(token);
  return token;
}

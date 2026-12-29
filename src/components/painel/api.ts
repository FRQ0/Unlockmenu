"use client";
/** Chave aleatória de um toque (pagamento, pedido): repetida, o banco não lança de novo. */
export function novaChave(): string {
  try {
    return crypto.randomUUID();
  } catch {
    const h = [...Array(32)].map(() => Math.floor(Math.random() * 16).toString(16)).join("");
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
  }
}

export const SEM_INTERNET = "Sem internet agora. Confira o Wi-Fi ou os dados do celular e tente de novo.";

export async function api<T = unknown>(url: string, method: string, body?: unknown): Promise<T> {
  let r: Response;
  try {
    r = await fetch(url, {
      method,
      headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    // "Failed to fetch" / "Load failed": a internet caiu no meio
    throw new Error(SEM_INTERNET);
  }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j as { error?: string }).error || "Algo deu errado. Tente de novo.");
  return j as T;
}

export type TipoMidia = "foto" | "video" | "logo" | "capa";

/** Upload em 3 passos: pede URL assinada → envia o arquivo → servidor valida e re-encoda. */
export async function enviarMidia(file: File, tipo: TipoMidia): Promise<{ url: string; poster_url?: string }> {
  const mime = file.type || (file.name.toLowerCase().endsWith(".mov") ? "video/quicktime" : "");
  const { caminho, url } = await api<{ caminho: string; url: string }>("/api/app/midia/upload-url", "POST", { tipo, mime, tamanho: file.size });
  const fd = new FormData();
  fd.append("cacheControl", "60");
  fd.append("", file);
  const up = await fetch(url, { method: "PUT", body: fd });
  if (!up.ok) throw new Error("Falha no envio do arquivo.");
  return api("/api/app/midia/processar", "POST", { tipo, caminho });
}

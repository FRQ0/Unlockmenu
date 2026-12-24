// Conta da mesa no celular do cliente (sem login): só leitura, pelo token da plaquinha.
// O cliente vê o que o garçom lançou, separado por pessoa. Pedir continua sendo com o garçom.
// Vai o mínimo: nome do item, quantidade, valor e o primeiro nome que o garçom anotou. Sem forma de pagamento.
import { z } from "zod";
import { handle, HttpError, json } from "@/lib/http";
import { adminClient } from "@/lib/supabase/admin";
import { clientIp, hashIp, requireRateLimit } from "@/lib/security";
import { mesaPublica, tenantPublico } from "@/lib/public-data";
import { contaDaMesa } from "@/lib/pedidos";

const ref = z.object({ slug: z.string().regex(/^[a-z0-9-]{3,40}$/), token: z.string().regex(/^[a-f0-9]{16,64}$/) }).strict();

export const GET = handle(async (req) => {
  const u = new URL(req.url);
  const q = ref.parse({ slug: u.searchParams.get("slug"), token: u.searchParams.get("token") });
  await requireRateLimit(`conta:ip:${hashIp(await clientIp())}`, 60, 300);
  const tenant = await tenantPublico(q.slug);
  if (!tenant || !tenant.ativo) throw new HttpError(404, "Mesa não encontrada.");
  const mesa = await mesaPublica(tenant.id, q.token);
  if (!mesa) throw new HttpError(404, "Mesa não encontrada.");

  const conta = await contaDaMesa(adminClient(), tenant.id, mesa.id);
  const porPessoa = new Map<string, { nome: string; itens: { nome: string; quantidade: number; valor: number }[]; total: number }>();
  for (const p of conta.pedidos)
    for (const i of p.itens) {
      const quem = i.cliente?.trim().split(/\s+/)[0] || "Mesa";
      const g = porPessoa.get(quem) ?? { nome: quem, itens: [], total: 0 };
      const valor = Math.round(i.preco * i.quantidade * 100) / 100;
      const igual = g.itens.find((x) => x.nome === i.nome);
      if (igual) {
        igual.quantidade += i.quantidade;
        igual.valor = Math.round((igual.valor + valor) * 100) / 100;
      } else g.itens.push({ nome: i.nome, quantidade: i.quantidade, valor });
      g.total = Math.round((g.total + valor) * 100) / 100;
      porPessoa.set(quem, g);
    }
  return json(
    { mesa: mesa.nome, pessoas: [...porPessoa.values()], total: conta.total, pago: conta.pago, falta: conta.falta },
    200,
  );
});

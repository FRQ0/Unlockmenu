import Link from "next/link";

// Uma tela só de fichas no menu: abas para vender (caixa) e validar.
export function FichasAbas({ atual, podeVender }: { atual: "caixa" | "validar"; podeVender: boolean }) {
  if (!podeVender) return null;
  const aba = (href: string, nome: string, on: boolean) => (
    <Link href={href} prefetch={false} className={`flex-1 rounded-lg py-2 text-center ${on ? "bg-white shadow-suave" : "text-grafite"}`}>{nome}</Link>
  );
  return (
    <div className="mx-auto max-w-md px-4 pt-3">
      <div className="grid grid-cols-2 gap-1 rounded-xl bg-papel p-1 text-sm font-bold">
        {aba("/app/caixa", "Vender fichas", atual === "caixa")}
        {aba("/app/fichas", "Validar fichas", atual === "validar")}
      </div>
    </div>
  );
}

// Painel do dono: baixar planilha das vendas e dos pagamentos (abre no Excel). Serve de cópia de segurança.
import { Download } from "lucide-react";

export function BaixarPlanilha() {
  return (
    <section className="card mt-3 p-5">
      <h2 className="font-bold">Baixar planilha</h2>
      <p className="mt-1 text-xs text-grafite">Guarde uma cópia das vendas e dos pagamentos no computador ou no Google Drive. O ideal é baixar uma vez por semana.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <a href="/api/app/exportar?tipo=vendas&dias=30" className="btn-secundario px-3 py-2 text-sm"><Download className="h-4 w-4" /> Vendas (30 dias)</a>
        <a href="/api/app/exportar?tipo=pagamentos&dias=30" className="btn-secundario px-3 py-2 text-sm"><Download className="h-4 w-4" /> Pagamentos (30 dias)</a>
      </div>
    </section>
  );
}

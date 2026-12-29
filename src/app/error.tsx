"use client";
// Erro inesperado numa página: mensagem em português e botão para tentar de novo (antes saía a tela do Next em inglês).
export default function Erro({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="flex min-h-dvh items-center justify-center px-6 text-center">
      <div>
        <h1 className="text-xl font-bold">Não deu para abrir esta tela agora</h1>
        <p className="mt-2 text-sm text-grafite">Pode ser a internet. Confira o Wi-Fi ou os dados do celular e tente de novo.</p>
        <button onClick={() => reset()} className="btn-escuro mt-5 px-5 py-3">Tentar de novo</button>
      </div>
    </main>
  );
}

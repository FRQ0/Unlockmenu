"use client";
// Erro que derruba a página inteira: mesma mensagem, em português.
export default function ErroGeral({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="pt-BR">
      <body style={{ fontFamily: "system-ui, sans-serif", display: "flex", minHeight: "100dvh", alignItems: "center", justifyContent: "center", textAlign: "center", padding: 24 }}>
        <div>
          <h1 style={{ fontSize: 20, fontWeight: 700 }}>Não deu para abrir esta tela agora</h1>
          <p style={{ marginTop: 8, fontSize: 14, color: "#555" }}>Pode ser a internet. Confira o Wi-Fi ou os dados do celular e tente de novo.</p>
          <button onClick={() => reset()} style={{ marginTop: 20, padding: "12px 20px", borderRadius: 12, background: "#0E1116", color: "#fff", fontWeight: 700, border: 0 }}>Tentar de novo</button>
        </div>
      </body>
    </html>
  );
}

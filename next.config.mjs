import { writeFileSync } from "node:fs";

// Versão desta publicação: a página compara com /versao.json e se recarrega sozinha quando muda.
const VERSAO = process.env.VERCEL_DEPLOYMENT_ID || process.env.VERCEL_GIT_COMMIT_SHA || "dev";
try {
  writeFileSync(new URL("./public/versao.json", import.meta.url), JSON.stringify({ v: VERSAO }) + "\n");
} catch {
  /* em execução o disco é só leitura: o arquivo já veio da publicação */
}

/** @type {import('next').NextConfig} */
const supabaseHost = (() => {
  try {
    return new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").hostname;
  } catch {
    return "";
  }
})();

const nextConfig = {
  env: { NEXT_PUBLIC_VERSAO: VERSAO },
  poweredByHeader: false, // não anuncia a tecnologia do servidor
  productionBrowserSourceMaps: false, // não publica o código-fonte original
  reactStrictMode: true,
  serverExternalPackages: ["sharp", "web-push", "ffmpeg-static"],
  outputFileTracingIncludes: {
    "/api/app/midia/processar": ["./node_modules/ffmpeg-static/ffmpeg"],
    // a página do delivery põe o estilo e o script dentro do HTML (lidos do disco no servidor)
    "/[slug]/delivery": ["./public/delivery-app/estilo.css", "./public/delivery-app/app.js"],
  },
  images: {
    formats: ["image/avif", "image/webp"],
    remotePatterns: supabaseHost ? [{ protocol: "https", hostname: supabaseHost, pathname: "/storage/v1/object/public/**" }] : [],
  },
  async headers() {
    // arquivos estáticos (o middleware cobre as páginas)
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
      { source: "/desinstalar-cozinha.bat", headers: [{ key: "Content-Type", value: "application/octet-stream" }, { key: "Content-Disposition", value: "attachment; filename=\"desinstalar-cozinha.bat\"" }] },
      { source: "/instalar-cozinha.bat", headers: [{ key: "Content-Type", value: "application/octet-stream" }, { key: "Content-Disposition", value: "attachment; filename=\"instalar-cozinha.bat\"" }] },
      { source: "/versao.json", headers: [{ key: "Cache-Control", value: "no-store, max-age=0" }] },
      { source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache" }, { key: "Service-Worker-Allowed", value: "/" }] },
    ];
  },
};

export default nextConfig;

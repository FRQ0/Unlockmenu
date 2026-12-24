// Instalador (Windows) de uma área da cozinha: cria um atalho do Chrome só daquela área,
// com uma pasta de perfil própria. Assim um computador com várias impressoras imprime cada
// área na sua: cada perfil do Chrome lembra a impressora escolhida na primeira impressão.
import { HttpError } from "@/lib/http";
import { staffRoute } from "@/lib/route";

const limpar = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").replace(/[^A-Za-z0-9 ]/g, "").trim();

export const GET = staffRoute(["dono", "gerente", "cozinha"], async ({ tenant }, req) => {
  const url = new URL(req.url);
  const area = (url.searchParams.get("area") ?? "").trim().slice(0, 20);
  const nome = limpar(area);
  if (!nome) throw new HttpError(400, "Escolha a área.");
  const pasta = `C:\\QG-Cozinha-${nome.replace(/ /g, "")}`;
  const link = `${url.origin}/app/cozinha?area=${encodeURIComponent(area)}&imprimir=1`;
  const atalho = `Cozinha ${nome}`;
  const flags = `--disable-backgrounding-occluded-windows --disable-renderer-backgrounding --disable-background-timer-throttling --user-data-dir="${pasta}"`;
  const casa = limpar(tenant.nome) || "Cozinha";

  const bat = `@echo off
chcp 65001 >nul
title ${casa} - impressora da area ${nome}
powershell -NoProfile -ExecutionPolicy Bypass -Command "$t = Get-Content -Raw -Encoding UTF8 '%~f0'; Invoke-Expression (($t -split '\\r?\\n#PS#\\r?\\n')[1])"
echo.
pause
exit /b

#PS#
$ErrorActionPreference = 'Stop'
try {
  $chrome = @(
    "$env:ProgramFiles\\Google\\Chrome\\Application\\chrome.exe",
    "\${env:ProgramFiles(x86)}\\Google\\Chrome\\Application\\chrome.exe",
    "$env:LOCALAPPDATA\\Google\\Chrome\\Application\\chrome.exe"
  ) | Where-Object { Test-Path $_ } | Select-Object -First 1
  if (-not $chrome) { throw 'Google Chrome nao encontrado. Instale o Chrome e rode este arquivo de novo.' }
  $flags = '${flags}'
  $link = '${link}'

  # 1) Primeira vez: abre a janela desta area SEM imprimir sozinho, para escolher a impressora dela
  Write-Host ''
  Write-Host 'Vai abrir a janela da area ${nome}.' -ForegroundColor Cyan
  Write-Host '  1. Entre com o PIN da cozinha.' -ForegroundColor Cyan
  Write-Host '  2. Toque em Impressora > Imprimir teste.' -ForegroundColor Cyan
  Write-Host '  3. Na tela de impressao, escolha a impressora da area ${nome} e imprima.' -ForegroundColor Cyan
  Write-Host '  4. Feche essa janela do Chrome e volte aqui.' -ForegroundColor Cyan
  Start-Process -FilePath $chrome -ArgumentList "$flags --app=$link" -Wait
  Read-Host 'Ja imprimiu o teste na impressora certa? Aperte Enter para continuar'

  # 2) Atalho que imprime sozinho (na impressora escolhida acima) e abre quando o Windows liga
  $shell = New-Object -ComObject WScript.Shell
  foreach ($p in @([Environment]::GetFolderPath('Desktop'), [Environment]::GetFolderPath('Startup'))) {
    $lnk = $shell.CreateShortcut((Join-Path $p '${atalho}.lnk'))
    $lnk.TargetPath = $chrome
    $lnk.Arguments = "--kiosk-printing $flags --app=$link"
    $lnk.IconLocation = "$chrome,0"
    $lnk.Description = 'Cozinha - area ${nome} (imprime sozinho)'
    $lnk.Save()
  }
  Start-Process -FilePath $chrome -ArgumentList "--kiosk-printing $flags --app=$link"
  Write-Host ''
  Write-Host 'PRONTO! O atalho "${atalho}" imprime sozinho os pedidos da area ${nome}.' -ForegroundColor Green
  Write-Host 'Ele abre sozinho quando o computador liga. Pode minimizar as outras janelas, menos esta.' -ForegroundColor Green
} catch {
  Write-Host ("ERRO: {0}" -f $_.Exception.Message) -ForegroundColor Red
  Write-Host 'Tire uma foto desta tela e mande para o suporte.' -ForegroundColor Red
}
`.replace(/\r?\n/g, "\r\n");

  return new Response(bat, {
    headers: {
      "Content-Type": "application/octet-stream",
      "Content-Disposition": `attachment; filename="cozinha-${nome.replace(/ /g, "-").toLowerCase()}.bat"`,
      "Cache-Control": "no-store",
    },
  });
});

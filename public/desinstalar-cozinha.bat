@echo off
chcp 65001 >nul
title Remover impressao da Cozinha
echo.
echo  Removendo o atalho da Cozinha deste computador...
echo.
powershell -NoProfile -ExecutionPolicy Bypass -Command "$t = Get-Content -Raw -Encoding UTF8 '%~f0'; Invoke-Expression (($t -split '\r?\n#PS#\r?\n')[1])"
echo.
pause
exit /b

#PS#
try {
  # fecha so a janela da Cozinha (perfil separado); o Chrome normal e o Saipos nao sao tocados
  Get-CimInstance Win32_Process -Filter "Name='chrome.exe'" | Where-Object { $_.CommandLine -match 'CozinhaPedidos' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  Start-Sleep -Seconds 1
  foreach ($pasta in @([Environment]::GetFolderPath('Desktop'), [Environment]::GetFolderPath('Startup'))) {
    foreach ($nome in @('Cozinha Pedidos.lnk', 'Salao.lnk', 'Sistema Fabinho.lnk')) {
      $lnk = Join-Path $pasta $nome
      if (Test-Path $lnk) { Remove-Item $lnk -Force }
    }
  }
  if (Test-Path 'C:\SistemaFabinho') { Remove-Item 'C:\SistemaFabinho' -Recurse -Force -ErrorAction SilentlyContinue }
  if (Test-Path 'C:\CozinhaPedidos') { Remove-Item 'C:\CozinhaPedidos' -Recurse -Force -ErrorAction SilentlyContinue }
  Write-Host '[OK] Atalho removido. A Cozinha nao abre mais sozinha quando o computador liga.' -ForegroundColor Green
} catch {
  Write-Host ("ERRO: {0}" -f $_.Exception.Message) -ForegroundColor Red
}

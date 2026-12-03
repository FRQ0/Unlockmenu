@echo off
chcp 65001 >nul
title Instalar impressao da Cozinha
echo.
echo  Configurando a impressora e o atalho da Cozinha...
echo.
powershell -NoProfile -ExecutionPolicy Bypass -Command "$t = Get-Content -Raw -Encoding UTF8 '%~f0'; Invoke-Expression (($t -split '\r?\n#PS#\r?\n')[1])"
echo.
pause
exit /b

#PS#
$ErrorActionPreference = 'Stop'
try {
  # 1) Impressora: escolhe a Tanca (ou pergunta) e deixa como padrao
  Set-ItemProperty -Path 'HKCU:\Software\Microsoft\Windows NT\CurrentVersion\Windows' -Name 'LegacyDefaultPrinterMode' -Value 1 -Type DWord
  $impressoras = @(Get-CimInstance Win32_Printer | Sort-Object Name)
  $tanca = $impressoras | Where-Object { $_.Name -match 'tanca' } | Select-Object -First 1
  if (-not $tanca) {
    Write-Host 'Nao achei uma impressora com o nome Tanca. Escolha a impressora termica:' -ForegroundColor Yellow
    for ($i = 0; $i -lt $impressoras.Count; $i++) { Write-Host ("  [{0}] {1}" -f ($i + 1), $impressoras[$i].Name) }
    $n = [int](Read-Host 'Digite o numero e aperte Enter')
    $tanca = $impressoras[$n - 1]
  }
  (New-Object -ComObject WScript.Network).SetDefaultPrinter($tanca.Name)
  Write-Host ("[OK] Impressora padrao: {0}" -f $tanca.Name) -ForegroundColor Green

  # 2) Acha o Google Chrome
  $chrome = @(
    "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
    "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
    "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe"
  ) | Where-Object { Test-Path $_ } | Select-Object -First 1
  if (-not $chrome) { throw 'Google Chrome nao encontrado. Instale o Chrome e rode este arquivo de novo.' }

  # 3) Cria o atalho "Cozinha Pedidos" (area de trabalho + abrir junto com o Windows)
  $argsChrome = '--kiosk-printing --disable-backgrounding-occluded-windows --disable-renderer-backgrounding --disable-background-timer-throttling --user-data-dir="C:\CozinhaPedidos" https://unlock-menu.vercel.app/app/cozinha'
  $shell = New-Object -ComObject WScript.Shell
  $destinos = @([Environment]::GetFolderPath('Desktop'), [Environment]::GetFolderPath('Startup'))
  foreach ($pasta in $destinos) {
    $lnk = $shell.CreateShortcut((Join-Path $pasta 'Cozinha Pedidos.lnk'))
    $lnk.TargetPath = $chrome
    $lnk.Arguments = $argsChrome
    $lnk.IconLocation = "$chrome,0"
    $lnk.Description = 'Cozinha - impressao automatica de pedidos'
    $lnk.Save()
  }
  Write-Host '[OK] Atalho "Cozinha Pedidos" criado na area de trabalho (e abre sozinho quando o Windows liga)' -ForegroundColor Green

  # 4) Abre a Cozinha (janela separada: nao mexe no Chrome do Saipos)
  Start-Process -FilePath $chrome -ArgumentList $argsChrome
  Write-Host ''
  Write-Host 'PRONTO! Na janela que abriu: entre com o login, va em Impressora > 80 mm > Imprimir teste' -ForegroundColor Cyan
  Write-Host 'e marque "Imprimir automatico". Deixe a janela aberta (pode ficar atras, so nao minimize).' -ForegroundColor Cyan
} catch {
  Write-Host ("ERRO: {0}" -f $_.Exception.Message) -ForegroundColor Red
  Write-Host 'Tire uma foto desta tela e mande para o suporte.' -ForegroundColor Red
}

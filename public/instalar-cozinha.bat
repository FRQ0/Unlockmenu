@echo off
chcp 65001 >nul
title Instalar impressao da Cozinha
echo.
echo  Configurando a impressora e o sistema...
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

  # 3) Uma janela so (Salao). Ela mesma imprime pedidos, fichas e contas, em qualquer tela do sistema
  $base = 'https://unlock-menu.vercel.app'
  $flags = '--kiosk-printing --disable-backgrounding-occluded-windows --disable-renderer-backgrounding --disable-background-timer-throttling --user-data-dir="C:\CozinhaPedidos"'
  $argsSistema = "$flags $base/app/garcom"
  $shell = New-Object -ComObject WScript.Shell
  $desk = [Environment]::GetFolderPath('Desktop')
  $startup = [Environment]::GetFolderPath('Startup')

  # fecha as janelas antigas (Cozinha + Salao) deste perfil; o Chrome normal nao e tocado
  Get-CimInstance Win32_Process -Filter "Name='chrome.exe'" | Where-Object { $_.CommandLine -match 'CozinhaPedidos' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  Start-Sleep -Seconds 2
  # apaga os atalhos antigos
  foreach ($pasta in @($desk, $startup)) {
    foreach ($nome in @('Cozinha Pedidos.lnk', 'Salao.lnk', 'Sistema Fabinho.lnk')) {
      $velho = Join-Path $pasta $nome
      if (Test-Path $velho) { Remove-Item $velho -Force }
    }
  }
  if (Test-Path 'C:\SistemaFabinho') { Remove-Item 'C:\SistemaFabinho' -Recurse -Force -ErrorAction SilentlyContinue }

  foreach ($pasta in @($desk, $startup)) {
    $lnk = $shell.CreateShortcut((Join-Path $pasta 'Sistema Fabinho.lnk'))
    $lnk.TargetPath = $chrome
    $lnk.Arguments = $argsSistema
    $lnk.IconLocation = "$chrome,0"
    $lnk.Description = 'Sistema do Fabinho - Salao, Cozinha e impressora'
    $lnk.WindowStyle = 3
    $lnk.Save()
  }
  Write-Host '[OK] Atalho "Sistema Fabinho" na area de trabalho; abre sozinho quando o Windows liga' -ForegroundColor Green

  # 4) Abre agora
  Start-Process -FilePath $chrome -ArgumentList $argsSistema
  Write-Host ''
  Write-Host 'PRONTO! Vai abrir UMA janela so. Entre com o login (so uma vez).' -ForegroundColor Cyan
  Write-Host 'Se for a primeira vez: menu Cozinha > Impressora > 80 mm > Imprimir teste e marque "Imprimir automatico".' -ForegroundColor Cyan
  Write-Host 'Depois pode usar qualquer tela (Salao, Caixa, Cozinha): a impressora imprime sozinha. So nao minimize o Chrome.' -ForegroundColor Cyan
} catch {
  Write-Host ("ERRO: {0}" -f $_.Exception.Message) -ForegroundColor Red
  Write-Host 'Tire uma foto desta tela e mande para o suporte.' -ForegroundColor Red
}

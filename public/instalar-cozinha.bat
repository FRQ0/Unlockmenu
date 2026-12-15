@echo off
chcp 65001 >nul
title Instalar impressao da Cozinha
echo.
echo  Configurando a impressora, a Cozinha e o Salao...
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

  # 3) Duas janelas no mesmo perfil (login uma vez so): Cozinha (imprime) e Salao
  $base = 'https://unlock-menu.vercel.app'
  $flags = '--kiosk-printing --disable-backgrounding-occluded-windows --disable-renderer-backgrounding --disable-background-timer-throttling --user-data-dir="C:\CozinhaPedidos"'
  $argsCozinha = "$flags $base/app/cozinha"
  $argsSalao = "$flags --new-window $base/app/garcom"
  $shell = New-Object -ComObject WScript.Shell
  $desk = [Environment]::GetFolderPath('Desktop')
  $startup = [Environment]::GetFolderPath('Startup')

  function Atalho($pasta, $nome, $alvo, $argumentos, $descricao, $estilo) {
    $lnk = $shell.CreateShortcut((Join-Path $pasta $nome))
    $lnk.TargetPath = $alvo
    $lnk.Arguments = $argumentos
    $lnk.IconLocation = "$chrome,0"
    $lnk.Description = $descricao
    if ($estilo) { $lnk.WindowStyle = $estilo }
    $lnk.Save()
  }
  Atalho $desk 'Cozinha Pedidos.lnk' $chrome $argsCozinha 'Cozinha - imprime os pedidos sozinho' $null
  Atalho $desk 'Salao.lnk' $chrome $argsSalao 'Salao - mesas, chamados e fichas' $null

  # abre as duas sozinho quando o Windows liga (uma depois da outra)
  $pastaSis = 'C:\SistemaFabinho'
  New-Item -ItemType Directory -Force -Path $pastaSis | Out-Null
  $cmd = "@echo off`r`nstart `"`" `"$chrome`" $argsCozinha`r`ntimeout /t 8 /nobreak >nul`r`nstart `"`" `"$chrome`" $argsSalao`r`n"
  Set-Content -Path (Join-Path $pastaSis 'abrir.cmd') -Value $cmd -Encoding ASCII
  $velho = Join-Path $startup 'Cozinha Pedidos.lnk'
  if (Test-Path $velho) { Remove-Item $velho -Force }
  $lnk = $shell.CreateShortcut((Join-Path $startup 'Sistema Fabinho.lnk'))
  $lnk.TargetPath = (Join-Path $pastaSis 'abrir.cmd')
  $lnk.WindowStyle = 7
  $lnk.Description = 'Abre a Cozinha e o Salao quando o computador liga'
  $lnk.Save()
  Write-Host '[OK] Atalhos "Cozinha Pedidos" e "Salao" na area de trabalho; os dois abrem sozinhos quando o Windows liga' -ForegroundColor Green

  # 4) Abre as duas agora
  Start-Process -FilePath (Join-Path $pastaSis 'abrir.cmd') -WindowStyle Minimized
  Write-Host ''
  Write-Host 'PRONTO! Vao abrir 2 janelas: Cozinha e Salao. Entre com o login (so uma vez).' -ForegroundColor Cyan
  Write-Host 'Na Cozinha: Impressora > 80 mm > Imprimir teste e marque "Imprimir automatico".' -ForegroundColor Cyan
  Write-Host 'Deixe as duas abertas (podem ficar uma atras da outra, so nao minimize a Cozinha).' -ForegroundColor Cyan
} catch {
  Write-Host ("ERRO: {0}" -f $_.Exception.Message) -ForegroundColor Red
  Write-Host 'Tire uma foto desta tela e mande para o suporte.' -ForegroundColor Red
}

#Requires -Version 5.1
<#
.SYNOPSIS
  Download WebView2 + kabuステーション installer, install what can be silent,
  leave a Desktop shortcut for GUI finish if needed.
#>
param(
  [string]$SetupDir = "C:\kabu-setup",
  [string]$TargetUser = "aquaadmin"
)

$ErrorActionPreference = "Continue"
New-Item -ItemType Directory -Force -Path $SetupDir | Out-Null
$log = Join-Path $SetupDir "install-kabustation.log"
function Log([string]$m) {
  $line = "$(Get-Date -Format o) $m"
  Add-Content -Path $log -Value $line
  Write-Output $m
}

Log "==> Install-KabuStationApp start"

# Already installed?
$existing = @(
  "${env:ProgramFiles}\kabuStation\kabuStation.exe",
  "${env:ProgramFiles(x86)}\kabuStation\kabuStation.exe",
  "${env:LOCALAPPDATA}\kabuStation\kabuStation.exe"
) | Where-Object { Test-Path $_ }
if (-not $existing) {
  $hit = Get-ChildItem -Path "$env:ProgramFiles","${env:ProgramFiles(x86)}","$env:LOCALAPPDATA" `
    -Filter "*kabu*.exe" -Recurse -ErrorAction SilentlyContinue |
    Where-Object { $_.Name -match 'kabuStation|株' } |
    Select-Object -First 3
  if ($hit) { $existing = @($hit.FullName) }
}
if ($existing) {
  Log ("ALREADY_INSTALLED " + ($existing -join "; "))
} else {
  Log "==> WebView2 Runtime"
  $wv = Join-Path $SetupDir "MicrosoftEdgeWebView2Setup.exe"
  try {
    Invoke-WebRequest -Uri "https://go.microsoft.com/fwlink/p/?LinkId=2124703" -OutFile $wv -UseBasicParsing
    $p = Start-Process -FilePath $wv -ArgumentList "/silent /install" -Wait -PassThru
    Log ("WebView2 exit=" + $p.ExitCode)
  } catch {
    Log ("WebView2 fail: " + $_.Exception.Message)
  }

  Log "==> Download kabuStation_Installer.exe"
  $installer = Join-Path $SetupDir "kabuStation_Installer.exe"
  Invoke-WebRequest -Uri "https://download.r30.kabu.co.jp/ap/kabustation/kabuStation_Installer.exe" `
    -OutFile $installer -UseBasicParsing
  Log ("installer bytes=" + (Get-Item $installer).Length)

  # Try common silent switches (vendor installer may ignore and need GUI)
  foreach ($args in @("/S", "/silent", "/quiet", "/VERYSILENT /NORESTART")) {
    Log ("try silent: " + $args)
    $p = Start-Process -FilePath $installer -ArgumentList $args -Wait -PassThru
    Log ("exit=" + $p.ExitCode)
    Start-Sleep 3
    $check = Get-ChildItem -Path "$env:ProgramFiles","${env:ProgramFiles(x86)}","$env:LOCALAPPDATA" `
      -Filter "kabuStation.exe" -Recurse -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($check) {
      Log ("INSTALLED_SILENT " + $check.FullName)
      $existing = @($check.FullName)
      break
    }
  }
}

$desktop = "C:\Users\$TargetUser\Desktop"
$publicDesktop = "C:\Users\Public\Desktop"
New-Item -ItemType Directory -Force -Path $desktop | Out-Null
$w = New-Object -ComObject WScript.Shell

function New-Lnk([string]$Path, [string]$Target, [string]$WorkDir, [string]$Desc) {
  $lnk = $w.CreateShortcut($Path)
  $lnk.TargetPath = $Target
  $lnk.WorkingDirectory = $WorkDir
  $lnk.Description = $Desc
  $lnk.WindowStyle = 1
  $lnk.Save()
  Log ("LNK " + $Path)
}

$installerPath = Join-Path $SetupDir "kabuStation_Installer.exe"
if ($existing -and $existing.Count -gt 0) {
  $exe = $existing[0]
  New-Lnk (Join-Path $desktop "1 kabuStation.lnk") $exe (Split-Path $exe -Parent) "kabuステーション"
  New-Lnk (Join-Path $publicDesktop "1 kabuStation.lnk") $exe (Split-Path $exe -Parent) "kabuステーション"
  # Startup
  $startup = "C:\Users\$TargetUser\AppData\Roaming\Microsoft\Windows\Start Menu\Programs\Startup"
  New-Item -ItemType Directory -Force -Path $startup | Out-Null
  New-Lnk (Join-Path $startup "kabuStation.lnk") $exe (Split-Path $exe -Parent) "kabuステーション autostart"
  Log "KABU_APP_READY"
} else {
  if (Test-Path $installerPath) {
    New-Lnk (Join-Path $desktop "0 Install-kabuStation.lnk") $installerPath $SetupDir "Run installer (GUI) then re-run Configure-KabuAutostart"
    New-Lnk (Join-Path $publicDesktop "0 Install-kabuStation.lnk") $installerPath $SetupDir "Run installer GUI"
    Log "KABU_INSTALLER_STAGED — Mickey: double-click 0 Install-kabuStation on Desktop"
  } else {
    Log "KABU_INSTALLER_MISSING"
  }
}

# Ensure ops shortcuts exist
$sync = Join-Path $SetupDir "Sync-Now.cmd"
$disc = Join-Path $SetupDir "Disconnect-Rdp-KeepDesktop.bat"
if (Test-Path $sync) {
  New-Lnk (Join-Path $desktop "3 Sync-Now.lnk") $sync $SetupDir "Sync after API green"
}
if (Test-Path $disc) {
  New-Lnk (Join-Path $desktop "4 Disconnect-RDP-KeepDesktop.lnk") $disc $SetupDir "Disconnect keep desktop"
} elseif (Test-Path (Join-Path $SetupDir "Disconnect-Rdp-KeepDesktop.ps1")) {
  $lnk = $w.CreateShortcut((Join-Path $desktop "4 Disconnect-RDP-KeepDesktop.lnk"))
  $lnk.TargetPath = "powershell.exe"
  $lnk.Arguments = "-NoProfile -ExecutionPolicy Bypass -File `"$SetupDir\Disconnect-Rdp-KeepDesktop.ps1`""
  $lnk.WorkingDirectory = $SetupDir
  $lnk.Description = "Disconnect keep desktop"
  $lnk.Save()
  Log "LNK 4 Disconnect (ps1)"
}

Log "INSTALL_KABU_STATION_DONE"

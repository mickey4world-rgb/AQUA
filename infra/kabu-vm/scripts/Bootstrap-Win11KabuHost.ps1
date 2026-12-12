#Requires -Version 5.1
<#
.SYNOPSIS
  Win11 kabu VM 初回セットアップ（旧 vm-kabu-aqua 相当の準備）。
  Tailscale / Node / bridge / kabu-setup スクリプト / セッション維持 / タスク登録。

.NOTES
  管理者 PowerShell で実行。TAILSCALE_AUTHKEY があれば無人参加。
  .env は既存があれば保持。無ければ .env.example から作成（秘密は手動）。
#>
param(
  [string]$Hostname = "vm-kabu-aqua-w11",
  [string]$AuthKey = $env:TAILSCALE_AUTHKEY,
  [string]$BridgeRoot = "C:\kabu-bridge",
  [string]$SetupDir = "C:\kabu-setup"
)

$ErrorActionPreference = "Stop"

function Test-Admin {
  $id = [Security.Principal.WindowsIdentity]::GetCurrent()
  $p = New-Object Security.Principal.WindowsPrincipal($id)
  return $p.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
}
if (-not (Test-Admin)) { throw "Run elevated PowerShell as Administrator." }

New-Item -ItemType Directory -Force -Path $BridgeRoot, $SetupDir, (Join-Path $SetupDir "scripts") | Out-Null
$log = Join-Path $SetupDir "bootstrap-win11.log"
function Log([string]$m) {
  $line = "$(Get-Date -Format o) $m"
  Add-Content -Path $log -Value $line
  Write-Host $m
}

Log "==> Bootstrap Win11 kabu host start"

# --- RDP (private/Tailscale path; NSG should deny Internet after bootstrap) ---
Log "==> Enable Remote Desktop"
Set-ItemProperty -Path "HKLM:\System\CurrentControlSet\Control\Terminal Server" -Name "fDenyTSConnections" -Value 0
Enable-NetFirewallRule -DisplayGroup "Remote Desktop" -ErrorAction SilentlyContinue

# --- Tokyo TZ early ---
try { Set-TimeZone -Id "Tokyo Standard Time"; Log "TZ=Tokyo" } catch { Log "TZ skip: $($_.Exception.Message)" }

# --- Tailscale ---
$tailscale = Get-Command tailscale.exe -ErrorAction SilentlyContinue
if (-not $tailscale) {
  Log "==> Install Tailscale"
  $msi = Join-Path $env:TEMP "tailscale-setup.msi"
  Invoke-WebRequest -Uri "https://pkgs.tailscale.com/stable/tailscale-setup-latest-amd64.msi" -OutFile $msi -UseBasicParsing
  $p = Start-Process msiexec.exe -ArgumentList "/i `"$msi`" /quiet /norestart" -Wait -PassThru
  if ($p.ExitCode -ne 0 -and $p.ExitCode -ne 3010) { throw "msiexec exit $($p.ExitCode)" }
  $env:Path = [System.Environment]::GetEnvironmentVariable("Path", "Machine") + ";" +
    [System.Environment]::GetEnvironmentVariable("Path", "User")
  $tailscale = Get-Command tailscale.exe -ErrorAction SilentlyContinue
  if (-not $tailscale) { throw "tailscale.exe missing after install — open new shell and re-run" }
}
if ($AuthKey -and $AuthKey.Trim().Length -gt 0) {
  Log "==> tailscale up (auth-key, hostname=$Hostname)"
  & tailscale.exe up --auth-key=$AuthKey --hostname=$Hostname --accept-dns=$true --unattended
} else {
  Log "==> No TAILSCALE_AUTHKEY — run: tailscale up --hostname=$Hostname --accept-dns=true --unattended"
}
try { & tailscale.exe status | Out-String | ForEach-Object { Log $_.TrimEnd() } } catch { Log "tailscale status later" }

# --- Node LTS (MSI first — Azure gallery images often lack winget in SYSTEM context) ---
function Refresh-Path {
  $env:Path = [System.Environment]::GetEnvironmentVariable("Path", "Machine") + ";" +
    [System.Environment]::GetEnvironmentVariable("Path", "User")
}
if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  Log "==> Install Node.js 22 LTS (MSI)"
  $nodeMsi = Join-Path $env:TEMP "node-lts.msi"
  $nodeUrl = "https://nodejs.org/dist/v22.21.1/node-v22.21.1-x64.msi"
  try {
    Invoke-WebRequest -Uri $nodeUrl -OutFile $nodeMsi -UseBasicParsing
    $np = Start-Process msiexec.exe -ArgumentList "/i `"$nodeMsi`" /quiet /norestart" -Wait -PassThru
    Log ("node msiexec exit=" + $np.ExitCode)
  } catch {
    Log ("node MSI failed: " + $_.Exception.Message)
    $winget = Get-Command winget -ErrorAction SilentlyContinue
    if ($winget) {
      Log "==> Fallback winget Node LTS"
      & winget install -e --id OpenJS.NodeJS.LTS --accept-package-agreements --accept-source-agreements
    }
  }
  Refresh-Path
  foreach ($extra in @(
    "${env:ProgramFiles}\nodejs",
    "${env:ProgramFiles(x86)}\nodejs"
  )) {
    if ((Test-Path $extra) -and ($env:Path -notlike "*$extra*")) {
      $env:Path = "$extra;" + $env:Path
    }
  }
}
if (Get-Command node -ErrorAction SilentlyContinue) {
  Log ("node=" + (node -v) + " npm=" + (npm -v))
} else {
  Log "NODE_MISSING — bridge npm install will be skipped; re-run after Node install"
}

# --- Fetch repo scripts + bridge (same as Update-BridgeOnVm) ---
Log "==> Fetch AQUA main.zip"
$zip = Join-Path $SetupDir "aqua-main.zip"
Invoke-WebRequest -Uri "https://github.com/mickey4world-rgb/AQUA/archive/refs/heads/main.zip" -OutFile $zip -UseBasicParsing
$extract = Join-Path $SetupDir "aqua-extract"
if (Test-Path $extract) { Remove-Item $extract -Recurse -Force }
Expand-Archive -Path $zip -DestinationPath $extract -Force
$src = Get-ChildItem $extract -Directory | Select-Object -First 1
$bridgeSrc = Join-Path $src.FullName "tools\kabu-bridge"
if (-not (Test-Path (Join-Path $bridgeSrc "package.json"))) { throw "bridge src missing" }

$envBackup = Join-Path $SetupDir "kabu-bridge.env.bak"
if (Test-Path (Join-Path $BridgeRoot ".env")) {
  Copy-Item (Join-Path $BridgeRoot ".env") $envBackup -Force
}
Copy-Item -Path (Join-Path $bridgeSrc "*") -Destination $BridgeRoot -Recurse -Force
if (Test-Path $envBackup) {
  Copy-Item $envBackup (Join-Path $BridgeRoot ".env") -Force
}

$scriptsDir = Join-Path $SetupDir "scripts"
foreach ($scriptName in @(
  "Ensure-KabuSyncAutomation.ps1",
  "Configure-KabuDesktopShortcuts.ps1",
  "Configure-KabuSessionKeepAlive.ps1",
  "Keep-KabuConsoleSession.ps1",
  "Disconnect-Rdp-KeepDesktop.ps1",
  "Recover-KabuApiIfNeeded.ps1",
  "Heal-CashOrderEnv.ps1",
  "Verify-KabuOpsOnVm.ps1",
  "Update-BridgeOnVm.ps1",
  "Install-TailscaleForPhoneAccess.ps1",
  "Configure-KabuAutostart.ps1",
  "Enable-KabuAutoLogon.ps1",
  "Set-KabuVmJapanese.ps1",
  "Bootstrap-Win11KabuHost.ps1"
)) {
  $p = Join-Path $src.FullName ("infra\kabu-vm\scripts\" + $scriptName)
  if (Test-Path -LiteralPath $p) {
    Copy-Item $p (Join-Path $scriptsDir $scriptName) -Force
    Copy-Item $p (Join-Path $SetupDir $scriptName) -Force
  }
}

# --- npm install ---
if ((Test-Path (Join-Path $BridgeRoot "package.json")) -and (Get-Command npm -ErrorAction SilentlyContinue)) {
  Log "==> npm install in $BridgeRoot"
  Push-Location $BridgeRoot
  try {
    & npm.cmd install
    if ($LASTEXITCODE -ne 0) { Log ("npm install exit=" + $LASTEXITCODE) }
  } catch {
    Log ("npm install error: " + $_.Exception.Message)
  } finally { Pop-Location }
} elseif (Test-Path (Join-Path $BridgeRoot "package.json")) {
  Log "SKIP npm install (npm missing)"
}

$envPath = Join-Path $BridgeRoot ".env"
if (-not (Test-Path $envPath)) {
  $example = Join-Path $BridgeRoot ".env.example"
  if (Test-Path $example) {
    Copy-Item $example $envPath
    Log "==> Created .env from example — fill secrets (copy from old VM / .env.vm.local)"
  }
}
if (Test-Path $envPath) {
  icacls $envPath /inheritance:r | Out-Null
  icacls $envPath /grant:r "Administrators:(F)" "SYSTEM:(F)" "$env:USERNAME:(R)" | Out-Null
}

# --- Firewall block kabu API ---
Log "==> Block inbound 18080/18081"
foreach ($port in @(18080, 18081)) {
  $ruleName = "Block-KabuApi-Inbound-$port"
  if (-not (Get-NetFirewallRule -DisplayName $ruleName -ErrorAction SilentlyContinue)) {
    New-NetFirewallRule -DisplayName $ruleName -Direction Inbound -Action Block -Protocol TCP -LocalPort $port -Profile Any -Enabled True | Out-Null
  }
}

# --- Session keepalive + tasks + shortcuts ---
if (Test-Path (Join-Path $SetupDir "Configure-KabuSessionKeepAlive.ps1")) {
  Log "==> SessionKeepAlive"
  & powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $SetupDir "Configure-KabuSessionKeepAlive.ps1") -SetupDir $SetupDir
}
if (Test-Path (Join-Path $SetupDir "Ensure-KabuSyncAutomation.ps1")) {
  Log "==> Ensure-KabuSyncAutomation"
  & powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $SetupDir "Ensure-KabuSyncAutomation.ps1") -BridgeRoot $BridgeRoot -SetupDir $SetupDir
}
if (Test-Path (Join-Path $SetupDir "Configure-KabuDesktopShortcuts.ps1")) {
  Log "==> Desktop shortcuts"
  & powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $SetupDir "Configure-KabuDesktopShortcuts.ps1") -SetupDir $SetupDir
}

Log "BOOTSTRAP_WIN11_OK"
Log "NEXT: 1) Hello PIN  2) kabu passkey  3) fill C:\kabu-bridge\.env  4) Autologon  5) remove bootstrap public IP"
Get-ScheduledTask -TaskName "kabu-bridge-*" -ErrorAction SilentlyContinue | ForEach-Object {
  Log ("TASK " + $_.TaskName + " " + $_.State)
}

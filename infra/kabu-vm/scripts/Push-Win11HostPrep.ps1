#Requires -Version 5.1
<#
.SYNOPSIS
  From the laptop: push Bootstrap (+ optional .env) to vm-kabu-aqua-w11 via Azure Run Command.
#>
param(
  [string]$ResourceGroup = "rg-personal-apps-prod",
  [string]$VmName = "vm-kabu-aqua-w11",
  [string]$EnvLocalPath = (Join-Path $PSScriptRoot "..\.env.vm.local"),
  [switch]$IncludeEnv,
  [string]$TailscaleAuthKey = $env:TAILSCALE_AUTHKEY
)

$ErrorActionPreference = "Stop"
$runName = "bootstrap-win11-" + (Get-Date -Format "yyyyMMddHHmmss")
$tmp = Join-Path $env:TEMP ("kabu-" + $runName + ".ps1")

$authLine = ""
if ($TailscaleAuthKey -and $TailscaleAuthKey.Trim().Length -gt 0) {
  $escaped = $TailscaleAuthKey.Replace("'", "''")
  $authLine = "`$env:TAILSCALE_AUTHKEY = '$escaped'"
}

$envBlock = ""
if ($IncludeEnv) {
  if (-not (Test-Path -LiteralPath $EnvLocalPath)) { throw "Missing $EnvLocalPath" }
  $b64 = [Convert]::ToBase64String([IO.File]::ReadAllBytes((Resolve-Path $EnvLocalPath)))
  $envBlock = @"
New-Item -ItemType Directory -Force -Path C:\kabu-bridge | Out-Null
[IO.File]::WriteAllBytes('C:\kabu-bridge\.env', [Convert]::FromBase64String('$b64'))
icacls 'C:\kabu-bridge\.env' /inheritance:r | Out-Null
icacls 'C:\kabu-bridge\.env' /grant:r 'Administrators:(F)' 'SYSTEM:(F)' | Out-Null
Write-Output 'ENV_SEEDED'
"@
}

@"
`$ProgressPreference = 'SilentlyContinue'
`$ErrorActionPreference = 'Continue'
Write-Output ('PUSH_START ' + (hostname) + ' ' + (Get-Date -Format o))
$authLine
New-Item -ItemType Directory -Force -Path C:\kabu-setup | Out-Null
Invoke-WebRequest -Uri 'https://raw.githubusercontent.com/mickey4world-rgb/AQUA/main/infra/kabu-vm/scripts/Bootstrap-Win11KabuHost.ps1' -OutFile C:\kabu-setup\Bootstrap-Win11KabuHost.ps1 -UseBasicParsing
powershell.exe -NoProfile -ExecutionPolicy Bypass -File C:\kabu-setup\Bootstrap-Win11KabuHost.ps1
$envBlock
if (Test-Path C:\kabu-setup\bootstrap-win11.log) { Get-Content C:\kabu-setup\bootstrap-win11.log -Tail 60 }
Write-Output 'PUSH_END'
"@ | Set-Content -Path $tmp -Encoding UTF8

Write-Host "Creating run command $runName ..."
az vm run-command create `
  --resource-group $ResourceGroup `
  --vm-name $VmName `
  --run-command-name $runName `
  --location japaneast `
  --script "@$tmp" `
  --timeout-in-seconds 3600 `
  --async-execution false `
  -o json
Remove-Item $tmp -Force -ErrorAction SilentlyContinue
Write-Host "Done. Check Tailscale admin for hostname vm-kabu-aqua-w11 if auth key was set."

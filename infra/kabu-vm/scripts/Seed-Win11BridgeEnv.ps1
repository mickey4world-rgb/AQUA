#Requires -Version 5.1
<#
.SYNOPSIS
  Place C:\kabu-bridge\.env on Win11 host from local .env.vm.local content (stdin/base64).

.NOTES
  Prefer: copy from old VM after Tailscale, or paste from clipboard after RDP.
  Do not commit .env contents.
#>
param(
  [string]$BridgeRoot = "C:\kabu-bridge",
  [string]$EnvBase64,
  [string]$EnvFile
)

$ErrorActionPreference = "Stop"
New-Item -ItemType Directory -Force -Path $BridgeRoot | Out-Null
$dest = Join-Path $BridgeRoot ".env"

if ($EnvFile -and (Test-Path -LiteralPath $EnvFile)) {
  Copy-Item -LiteralPath $EnvFile -Destination $dest -Force
} elseif ($EnvBase64 -and $EnvBase64.Trim().Length -gt 0) {
  $bytes = [Convert]::FromBase64String($EnvBase64.Trim())
  [IO.File]::WriteAllBytes($dest, $bytes)
} else {
  throw "Provide -EnvFile or -EnvBase64"
}

icacls $dest /inheritance:r | Out-Null
icacls $dest /grant:r "Administrators:(F)" "SYSTEM:(F)" "$env:USERNAME:(R)" | Out-Null
Write-Host ("SEEDED_ENV bytes=" + (Get-Item $dest).Length)

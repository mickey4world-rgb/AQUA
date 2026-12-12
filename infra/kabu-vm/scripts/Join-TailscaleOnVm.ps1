#Requires -Version 5.1
<#
.SYNOPSIS
  Print Tailscale login URL or join with auth key (hostname vm-kabu-aqua-w11).
#>
param(
  [string]$Hostname = "vm-kabu-aqua-w11",
  [string]$AuthKey = $env:TAILSCALE_AUTHKEY
)

$ErrorActionPreference = "Continue"
$ts = "${env:ProgramFiles}\Tailscale\tailscale.exe"
if (-not (Test-Path $ts)) { $ts = "tailscale.exe" }

Write-Output ("tailscale_bin=" + $ts)
& $ts version 2>&1 | Out-String | Write-Output

if ($AuthKey -and $AuthKey.Trim().Length -gt 0) {
  & $ts up --auth-key=$AuthKey --hostname=$Hostname --accept-dns=true --unattended 2>&1 | Out-String | Write-Output
} else {
  # Short timeout so Run Command returns the login URL instead of hanging
  & $ts up --hostname=$Hostname --accept-dns=true --unattended --timeout=20s 2>&1 | Out-String | Write-Output
}

& $ts status 2>&1 | Out-String | Write-Output
Write-Output "JOIN_TAILSCALE_DONE"

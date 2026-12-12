#Requires -Version 5.1
<#
.SYNOPSIS
  Win11 kabu VM を日本語 UI・東京タイムゾーン・日本ロケールにする（デプロイ直後に実行）。

.DESCRIPTION
  Marketplace の Win11 は EN-US が多い。Install-Language で ja-JP を入れ、表示と言語を切り替える。
  管理者 PowerShell で実行。完了後に再起動が必要。

.EXAMPLE
  # On the new VM (or via az vm run-command):
  powershell -File C:\kabu-setup\Set-KabuVmJapanese.ps1
#>
[CmdletBinding()]
param(
  [switch]$SkipRestartPrompt
)

$ErrorActionPreference = "Stop"

Write-Host "==> Install language pack ja-JP (may take several minutes)"
Install-Language -Language ja-JP

Write-Host "==> User language list + display"
Set-WinUserLanguageList -LanguageList ja-JP, en-US -Force

Write-Host "==> Region Japan / Tokyo TZ / system locale"
Set-WinHomeLocation -GeoId 0x7A
Set-TimeZone -Id "Tokyo Standard Time"
Set-WinSystemLocale -SystemLocale ja-JP
Copy-UserInternationalSettingsToSystem -WelcomeScreen $true -NewUser $true

Write-Host "JAPANESE_LANG_OK"
Write-Host "Manual: Settings > Time & language > Language > Japanese > Options > Hardware keyboard = Japanese 106/109"
Write-Host "Then: Settings > Accounts > Sign-in options > Windows Hello PIN (required for kabu passkey)"

if (-not $SkipRestartPrompt) {
  Write-Host "Reboot recommended now: Restart-Computer"
}

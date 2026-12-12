#Requires -Version 5.1
<#
.SYNOPSIS
  Apply ja-JP display language for aquaadmin (Run Command is SYSTEM; UI override must run as the user).
  Also kill stuck visible logon cmd windows and re-register hidden scheduled tasks.
#>
param(
  [string]$TargetUser = "aquaadmin",
  [string]$SetupDir = "C:\kabu-setup",
  [string]$BridgeRoot = "C:\kabu-bridge"
)

$ErrorActionPreference = "Continue"
Write-Output ("APPLY_JA_START " + (Get-Date -Format o))

# --- Kill stuck Interactive logon consoles (wait-ready / recover can hang with visible windows) ---
Get-CimInstance Win32_Process -Filter "Name='cmd.exe' OR Name='powershell.exe'" | ForEach-Object {
  $cl = [string]$_.CommandLine
  if ($cl -match 'run-(trade|sync)-after-logon|wait-ready|Recover-KabuApiIfNeeded|Keep-KabuConsoleSession') {
    Write-Output ("KILL pid=" + $_.ProcessId + " " + $cl.Substring(0, [Math]::Min(120, $cl.Length)))
    Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue
  }
}

# --- Ensure language pack + system locale (SYSTEM-safe) ---
try { Install-Language -Language ja-JP | Out-Null } catch { Write-Output ("Install-Language: " + $_.Exception.Message) }
Set-WinSystemLocale -SystemLocale ja-JP
Set-WinHomeLocation -GeoId 0x7A
Set-TimeZone -Id "Tokyo Standard Time"

# --- One-shot Interactive task as aquaadmin: Set-WinUILanguageOverride in user session ---
$onceName = "kabu-apply-japanese-once"
$oncePs1 = Join-Path $SetupDir "apply-japanese-user-once.ps1"
@'
$ErrorActionPreference = "Continue"
try { Install-Language -Language ja-JP | Out-Null } catch {}
Set-WinUserLanguageList -LanguageList ja-JP, en-US -Force
Set-WinUILanguageOverride -Language ja-JP
try { Set-Culture -CultureInfo ja-JP } catch {}
Set-WinHomeLocation -GeoId 0x7A
try { Copy-UserInternationalSettingsToSystem -WelcomeScreen $true -NewUser $true } catch {}
"JA_USER_OK culture=$(Get-Culture) ui=$(Get-WinUILanguageOverride)" | Set-Content C:\kabu-setup\japanese-user-ok.txt -Encoding utf8
Unregister-ScheduledTask -TaskName "kabu-apply-japanese-once" -Confirm:$false -ErrorAction SilentlyContinue
'@ | Set-Content -Path $oncePs1 -Encoding UTF8

Unregister-ScheduledTask -TaskName $onceName -Confirm:$false -ErrorAction SilentlyContinue
$action = New-ScheduledTaskAction -Execute "powershell.exe" `
  -Argument ("-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"" + $oncePs1 + "`"")
$principal = New-ScheduledTaskPrincipal -UserId $TargetUser -LogonType Interactive -RunLevel Highest
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable
try { $settings.Hidden = $true } catch {}
# AtLogOn + immediate run while session exists
$trigger = New-ScheduledTaskTrigger -AtLogOn -User $TargetUser
Register-ScheduledTask -TaskName $onceName -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Force | Out-Null
try {
  Start-ScheduledTask -TaskName $onceName
  Write-Output "STARTED kabu-apply-japanese-once"
} catch {
  Write-Output ("START_ONCE_WARN " + $_.Exception.Message + " — will run on next logon")
}

# --- Re-fetch Ensure script if present locally; else use SetupDir copy ---
$ensure = Join-Path $SetupDir "Ensure-KabuSyncAutomation.ps1"
if (Test-Path $ensure) {
  Write-Output "==> Re-register automation (hidden tasks)"
  & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $ensure -BridgeRoot $BridgeRoot -SetupDir $SetupDir
}

Write-Output "APPLY_JA_DONE"
Write-Output "NEXT: sign out and sign in (or reboot) for Japanese UI"
if (Test-Path (Join-Path $SetupDir "japanese-user-ok.txt")) {
  Get-Content (Join-Path $SetupDir "japanese-user-ok.txt") | ForEach-Object { Write-Output $_ }
}

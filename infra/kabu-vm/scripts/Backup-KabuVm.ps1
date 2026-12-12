#Requires -Version 5.1
<#
.SYNOPSIS
  現行 kabu VM をすぐ戻せる形でバックアップする（OS ディスク スナップショット + 構成メモ）。

.DESCRIPTION
  - VM は deallocated / running どちらでも可（推奨: 停止中）
  - スナップショットは増分・Standard_LRS（安価）。削除しない限り課金は小さい
  - 切り戻し: Restore-KabuVmFromSnapshot.ps1 または旧 VM を再起動して Automation の VmName を戻す

.EXAMPLE
  pwsh -File infra/kabu-vm/scripts/Backup-KabuVm.ps1
#>
[CmdletBinding()]
param(
  [string]$ResourceGroup = "rg-personal-apps-prod",
  [string]$VmName = "vm-kabu-aqua",
  [string]$Location = "japaneast",
  [string]$OutDir = ""
)

$ErrorActionPreference = "Stop"
$stamp = Get-Date -Format "yyyyMMdd-HHmm"
if (-not $OutDir) {
  $OutDir = Join-Path $PSScriptRoot "..\backups"
}
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null

Write-Host "==> Inspect VM $VmName"
$vmJson = az vm show -g $ResourceGroup -n $VmName -o json
if (-not $vmJson) { throw "VM not found: $VmName" }
$vm = $vmJson | ConvertFrom-Json
$diskName = $vm.storageProfile.osDisk.name
$diskId = $vm.storageProfile.osDisk.managedDisk.id
$power = az vm get-instance-view -g $ResourceGroup -n $VmName --query "instanceView.statuses[?starts_with(code,'PowerState/')].displayStatus | [0]" -o tsv
Write-Host "OS disk: $diskName"
Write-Host "Power:   $power"

$snapName = "$diskName-snap-$stamp"
Write-Host "==> Create snapshot $snapName"
az snapshot create `
  --resource-group $ResourceGroup `
  --name $snapName `
  --source $diskId `
  --location $Location `
  --sku Standard_LRS `
  --incremental true `
  --tags app=aqua-kabu purpose=rollback-backup sourceVm=$VmName stamp=$stamp `
  | Out-Null

$snap = az snapshot show -g $ResourceGroup -n $snapName -o json | ConvertFrom-Json
Write-Host "SNAPSHOT_OK id=$($snap.id)"

$inventory = [ordered]@{
  stampedAtJst = (Get-Date).ToString("yyyy-MM-dd HH:mm:ss K")
  resourceGroup = $ResourceGroup
  vmName = $VmName
  powerState = $power
  location = $vm.location
  vmSize = $vm.hardwareProfile.vmSize
  osDiskName = $diskName
  osDiskId = $diskId
  snapshotName = $snapName
  snapshotId = $snap.id
  imageReference = $vm.storageProfile.imageReference
  securityProfile = $vm.securityProfile
  networkInterfaces = @($vm.networkProfile.networkInterfaces | ForEach-Object { $_.id })
  tags = $vm.tags
  rollback = @{
    keepOldVm = "Leave $VmName deallocated; do not delete until Win11 cutover is proven."
    restoreScript = "infra/kabu-vm/scripts/Restore-KabuVmFromSnapshot.ps1"
    weekdayStart = "infra/kabu-vm/scripts/Deploy-WeekdayVmStart.ps1 -VmName $VmName"
  }
}

$invPath = Join-Path $OutDir "kabu-vm-backup-$stamp.json"
$inventory | ConvertTo-Json -Depth 8 | Set-Content -Path $invPath -Encoding utf8
Write-Host "INVENTORY_OK $invPath"
Write-Host "BACKUP_COMPLETE stamp=$stamp snap=$snapName"
Write-Host "Next: deploy Win11 sibling (see docs/STOCK_KABU_PASSKEY.md) — do NOT delete $VmName yet."

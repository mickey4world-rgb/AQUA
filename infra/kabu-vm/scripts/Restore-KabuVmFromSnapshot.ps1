#Requires -Version 5.1
<#
.SYNOPSIS
  スナップショットから OS ディスクを復元し、緊急用に VM を付け替える／新規作成する材料を用意する。

.DESCRIPTION
  通常の切り戻しは「旧 VM vm-kabu-aqua を再起動 + Automation の VmName を戻す」が最速。
  本スクリプトは旧 VM を誤って消した場合や、ディスクだけ戻したいときの用。

  既定: スナップショット → 新マネージドディスク作成のみ（VM は触らない）。
  -AttachToNewVm は破壊的になりうるので明示指定が必要。

.EXAMPLE
  pwsh -File infra/kabu-vm/scripts/Restore-KabuVmFromSnapshot.ps1 -SnapshotName vm-kabu-aqua-osdisk-snap-20261212-2015
#>
[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)]
  [string]$SnapshotName,
  [string]$ResourceGroup = "rg-personal-apps-prod",
  [string]$Location = "japaneast",
  [string]$RestoredDiskName = "",
  [switch]$AttachToNewVm,
  [string]$NewVmName = "vm-kabu-aqua-restored"
)

$ErrorActionPreference = "Stop"
if (-not $RestoredDiskName) {
  $RestoredDiskName = "$SnapshotName-disk"
}

Write-Host "==> Snapshot $SnapshotName"
$snap = az snapshot show -g $ResourceGroup -n $SnapshotName -o json | ConvertFrom-Json
if (-not $snap) { throw "Snapshot not found" }

Write-Host "==> Create managed disk $RestoredDiskName from snapshot"
az disk create `
  --resource-group $ResourceGroup `
  --name $RestoredDiskName `
  --location $Location `
  --sku Standard_LRS `
  --source $snap.id `
  --tags app=aqua-kabu purpose=rollback-restore `
  | Out-Null

$disk = az disk show -g $ResourceGroup -n $RestoredDiskName -o json | ConvertFrom-Json
Write-Host "DISK_OK id=$($disk.id)"

if (-not $AttachToNewVm) {
  Write-Host "Restored disk only. Preferred rollback: start original vm-kabu-aqua and point Automation back."
  Write-Host "If original VM is gone, re-create VM manually attaching this disk (OS disk), then reinstall Tailscale if needed."
  Write-Host "RESTORE_DISK_COMPLETE name=$RestoredDiskName"
  return
}

Write-Host "AttachToNewVm is advanced — create VM from specialized image with --attach-os-disk"
Write-Host "Example (review before run):"
Write-Host @"
az vm create -g $ResourceGroup -n $NewVmName --location $Location ``
  --size Standard_B2s --nics <existing-or-new-nic> ``
  --attach-os-disk $($disk.id) --os-type Windows
"@
Write-Host "RESTORE_PREP_COMPLETE"

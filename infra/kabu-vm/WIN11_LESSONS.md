# Win11 kabu VM 試行の知見（2026-12）

> 本番は当面 **旧 Server `vm-kabu-aqua`**。Win11 はスナップショット温存後に VM 削除可。

## 依頼 ↔ 結果（要約）

| 狙い | 結果 |
|------|------|
| Windows Hello PIN → ステーションパスキー楽に | **未達**。Tailscale RDP ではサインインオプションに PIN が出ない（仕様に近い） |
| 日本語 UI | **達成**（`Set-KabuVmJapanese` + aquaadmin 向け UI override + 再サインイン） |
| Tailscale / bridge / 自動化 | **達成**（auth URL 再承認が何度か必要だった） |
| 株ステーション | **GUI インストーラ必須**（session0 無言インストールはハング） |

## 残しているもの

- スナップショット: `vm-kabu-aqua-w11-osdisk-snap-*`（Backup-KabuVm.ps1 実行時の名前）
- Bicep: `main-win11.bicep` / `parameters-win11.json`（既定サイズ **Standard_B4ms**）
- スクリプト: `Bootstrap-Win11KabuHost.ps1`, `Apply-JapaneseForAquaadmin.ps1`, `Install-KabuStationApp.ps1`, `Connect-KabuWin11-Tailscale.rdp`
- ローカルメモ: `.deploy-credentials-win11.local`（パスワード・再作成用。Git 禁止）

## 再作成するとき（最短）

1. `az deployment group create`（`main-win11.bicep`）またはスナップショットからディスク復元  
2. `Bootstrap-Win11KabuHost.ps1`（Tailscale / Node / bridge / タスク）  
3. `Apply-JapaneseForAquaadmin.ps1` → サインアウト／再ログイン  
4. デスクトップ `0 Install-kabuStation` または `Install-KabuStationApp.ps1` 後 GUI インストール  
5. Hello PIN は **RDP では期待しない**。スマホ QR パスキー（`docs/STOCK_KABU_PASSKEY.md` 案 B）を既定に  
6. 公開 IP は一時 bootstrap のみ。Tailscale 参加後は必ず削除  

## 課金メモ

- deallocate 温存 ≈ OS ディスクのみ（Standard HDD ~127GB で月約 900〜1,000 円目安）  
- **スナップショットのみ**残す方が安いことが多い（増分・実使用量）  
- コンピュート（B4ms）は deallocate / 削除で停止  

## 運用判断（Mickey 2026-12）

パスキー可否は Server / Win11 で RDP 上ほぼ同じ → **当面本番は旧 Server**。  
Win11 は将来・Trusted Launch / 日本語済みイメージの保険としてスナップショット保持。

# kabuステーション パスキーと VM（運用負荷の下げ方）

> **依頼の原文**: パスキー必須だが VM OS が非対応のため、モバイルでパスキー解除→リモートでパスワードログインしており負荷が高い。Windows パスキー化や OS 日本語化も含め改善したい。  
> **実装プロキシ**: 現状 VM は Windows Server 2022。証券は kabuステーション向けに **Windows Hello パスキー** を推奨（ブラウザ系パスキーはステーション不可）。  
> **差分チェック**: 「Server のままパスキー必須を満たす」は証券・OS制約と矛盾しやすい。改善の本丸は **Win11 + Hello**、または **スマホ横断認証**。パスワード自動入力は採用しない。

関連: [`STOCK_KABU_OPS.md`](./STOCK_KABU_OPS.md) · [`STOCK_KABU_PHONE_LOGIN.md`](./STOCK_KABU_PHONE_LOGIN.md) · 証券案内: [パスキー認証](https://kabu.com/support/security/passkey.html)

---

## 1. いま負荷が高い理由（5-Whys）

1. 証券がログインにパスキーを必須化（2026-10 以降）した  
2. kabuステーションは **Windows Hello（または同等の端末パスキー）** を想定。Google/Microsoft パスワードマネージャのパスキーは **ステーションでは使えない**  
3. 現行 Azure VM は **Windows Server 2022**（`2022-datacenter-azure-edition-smalldisk`）  
4. Server 2022 ではサインインオプションに **Windows Hello PIN が出ない／設定できない** ことが多く、パスキー登録が詰まる（同様の報告: [kabusapi #1430](https://github.com/kabucom/kabusapi/issues/1430)。証券側は API Issues ではパスキー非回答・サポート窓口へ誘導）  
5. その結果、スマホでパスキー解除→リモートでパスワード、という **二段オペ** になっている  

**自動化しないもの（既存方針のまま）**

- パスワード／OTP／パスキーの **プログラム自動入力**（規約・セキュリティ・朝メンテでセッションが切れるため）
- ステーションの Kill→再起動での「復旧」（OTP/パスキー地獄）

---

## 2. 改善案の優先順位

| 優先 | 方法 | 朝の操作 | 向き |
|------|------|----------|------|
| **A（推奨）** | VM を **Windows 11** に作り直し → **Windows Hello PIN** を有効化 → 証券サイト／ステーションで **Hello パスキー登録** | Tailscale → ステーション起動 → **PIN（または顔/指紋があれば）でパスキー** | パスキー必須と長期運用が一致。日本語化も同時にやる |
| **B（即試せる）** | 現行 Server のまま、ログイン時に **スマホ横断（QR）** で登録済みスマホパスキーを使う | Tailscale → QR をスマホで読む → 生体/端末ロック | 作り直し不要。ステーションが WebAuthn/クロスデバイス UI を出せるか要実機確認 |
| **C** | USB **FIDO2 セキュリティキー**をパスキーとして登録（可能なら） | キーを手元に用意し RDP/WebAuthn リダイレクト、または VM にパススルー | 自宅固定なら可。携帯だけの朝オペとは相性が悪い |
| **D（現状）** | パスキー一時解除 → パスワード＋追加認証 | モバイル解除 + VM パスワード | **負荷最大**。移行までの暫定のみ |

### A. Windows 11 + Hello（本命）

1. 新規 VM（Trusted Launch / vTPM 推奨）  
   - 例: `MicrosoftWindowsDesktop` / `windows-11` / `win11-24h2-pro` または `win11-25h2-pro`  
   - **ライセンス**: Azure 上の Windows クライアントは [マルチテナント ホスティング](https://learn.microsoft.com/ja-jp/azure/virtual-machines/windows/windows-desktop-multitenant-hosting-deployment) の権利（Windows 11 Enterprise E3/E5 等）が必要な場合あり。個人サブスクの可否は Mickey 側で確認  
2. デプロイ直後に **日本語化**（下記 §3）  
3. 設定 → アカウント → サインイン オプション → **Windows Hello PIN**  
4. 証券「パスキー管理」で **Windows Hello** を保存先にしてパスキー追加（ステーション専用。ブラウザ用だけだと不足）  
5. 既存の AutoLogon・スタートアップ・bridge・Kill 禁止・Tailscale を載せ直し  
6. 朝オペ: 起動待ち → Tailscale → ステーションで **パスキー（PIN）** → 緑 → Disconnect  

オラクル: 「パスキー解除なしで朝ログインできる」「`needs_otp` 相当の再認証がパスキー1回で済む」

### B. クロスデバイス（暫定・試行）

証券案内どおり、PC 側に Hello が無くても **スマホの登録済みパスキー + QR** で認証できる場合がある（「利用しているパソコンがパスワードマネージャーに対応していない場合」向け）。

1. スマホ側に証券パスキーが登録済みであること  
2. VM 上のステーション／Windows セキュリティが「iPhone / Android デバイス」を出すこと  
3. Tailscale 経由でも QR が読めること（画面共有の解像度・遅延に注意）  

出せない／読めないなら A へ進む。

### C / D

C はキー管理と朝の携帯オペが噛み合いにくい。D は廃止目標。

---

## 3. OS 日本語化（見直し時は必須）

Marketplace の Win11 イメージは多くの場合 **EN-US のみ**。作り直し時はデプロイ直後に日本語化する（文字化け・作業時間の削減）。

管理者 PowerShell（要約。詳細は [Microsoft Japan サポート Blog](https://jpwinsup.github.io/blog/2025/06/30/UserInterfaceAndApps/LanguageSupport_IME/japanese_localization_of_azure_vm/)）:

```powershell
Install-Language ja-JP
Set-WinUserLanguageList ja,en-US -Force
Set-WinHomeLocation -GeoId 0x7A
Set-TimeZone -Id "Tokyo Standard Time"
Set-WinSystemLocale -SystemLocale ja-JP
Copy-UserInternationalSettingsToSystem -WelcomeScreen $True -NewUser $True
# 再起動後、キーボード 106/109 を GUI で確認
```

**注意**: Server 2022 では `Install-Language` が使えない／制限される場合がある。日本語化を本気でやるなら **Win11 作り直しとセット**が楽。

既存 Server のまま最低限やるなら:

- 表示言語パック（可能な範囲）
- タイムゾーン Tokyo（既に自動化あり）
- ターミナル／メモ帳のフォントを日本語対応に固定

---

## 4. 「少しでも自動化」できる範囲（現行方針の延長）

パスキー入力そのものは人手のまま。下げられるのは周辺だけ。

| 既にある | まだ足せる |
|----------|------------|
| 平日 07:00 起動・AutoLogon・ステーション起動 | Win11 化後の Hello セットアップ手順をチェックリスト化 |
| wait-ready / `needs_otp` メール | 朝の kabu-check 文言を「パスキー／OTP」に揃える |
| Kill 禁止・Disc→console | B の QR 手順を PHONE_LOGIN に追記（実機確認後） |
| Sync-Now / market-tick | `main-win11.bicep` + Backup/Restore スクリプト |

---

## 5. 本命移行ランブック（Win11・バックアップ付き）

**不変条件**: 旧 `vm-kabu-aqua` は **証明が取れるまで削除しない**（deallocate のまま残す）。スナップショットも残す。

### 5.1 バックアップ（切り戻し用）

```powershell
pwsh -File infra/kabu-vm/scripts/Backup-KabuVm.ps1
```

成功マーカー: `BACKUP_COMPLETE` / `SNAPSHOT_OK`  
成果物: Azure スナップショット `vm-kabu-aqua-osdisk-snap-YYYYMMDD-HHMM` + `infra/kabu-vm/backups/kabu-vm-backup-*.json`

通常の切り戻し（最速）:

1. 新 VM の平日起動を止める／Automation の `-VmName` を `vm-kabu-aqua` に戻す  
2. `az vm start -g rg-personal-apps-prod -n vm-kabu-aqua`  
3. Tailscale で旧ホストへ戻る  

ディスクだけ戻す場合: `Restore-KabuVmFromSnapshot.ps1 -SnapshotName ...`

### 5.2 新 VM デプロイ（旧とは別名）

| 項目 | 値 |
|------|-----|
| 名前 | `vm-kabu-aqua-w11` |
| OS | Windows 11（Trusted Launch + vTPM） |
| テンプレ | `infra/kabu-vm/main-win11.bicep` + `parameters-win11.json` |
| ネットワーク | **別 VNet**（旧を触らない） |
| ライセンス | Azure 上 Win11 は [マルチテナント ホスティング](https://learn.microsoft.com/ja-jp/azure/virtual-machines/windows/windows-desktop-multitenant-hosting-deployment) の権利が必要な場合あり（Mickey 確認） |

```powershell
cd infra/kabu-vm
$adminPass = Read-Host "Win11 VM admin password" -AsSecureString
# ... SecureString → plain for az only, then Remove-Variable ...
az deployment group what-if -g rg-personal-apps-prod `
  --template-file main-win11.bicep --parameters `@parameters-win11.json `
  --parameters adminPassword=PLACEHOLDER

az deployment group create -g rg-personal-apps-prod `
  --template-file main-win11.bicep --parameters `@parameters-win11.json `
  --parameters adminPassword=$adminPassText
```

### 5.3 新 VM 上のセットアップ順

1. Tailscale インストール（ホスト名例: `vm-kabu-aqua-w11`）→ 接続確認  
2. `Set-KabuVmJapanese.ps1` → 再起動 → キーボード 106/109  
3. **Windows Hello PIN** を設定  
4. 証券サイトで **Windows Hello パスキー**を追加（ステーション用）  
5. kabuステーション インストール → パスキーでログイン → API 緑  
6. `Install-KabuHost.ps1` + `.env`（旧から手運び。チャット禁止）  
7. SessionKeepAlive / Autologon / Autostart / `Update-BridgeOnVm.ps1`  
8. `Verify-KabuOpsOnVm.ps1`  
9. 平日 Automation の VmName を `vm-kabu-aqua-w11` に切替  
10. 旧 `vm-kabu-aqua` は **deallocate のまま 1〜2 週間**残す。問題なければスナップショット保持のまま削除検討  

### 5.4 完了オラクル

| チェック | 合格 |
|----------|------|
| バックアップ | スナップショットが Portal に存在 |
| 旧 VM | まだ削除されていない |
| 日本語 | 設定 UI・エクスプローラーが日本語 |
| Hello | PIN でサインイン／パスキー登録可 |
| ステーション | パスキー解除なしでログイン → API 緑 |
| 売買系 | probe / sync / dry-run または LIVE 準備 OK |
| 切り戻し | 旧 VM Start で 1 営業日戻れる手順が書ける |

### 5.5 試行結果（2026-12）と次の一手

**試行済み**: Win11 Trusted Launch 兄弟 VM をデプロイし、日本語化・Tailscale・bridge・株ステーションまでセットアップ。  
**未達**: RDP（Tailscale 含む）では **Windows Hello PIN が出ない** → パスキー楽化の主目的は取れず。  
**判断**: 当面の本番は旧 **Server `vm-kabu-aqua`**。Win11 は知見＋スナップショット温存（詳細 `infra/kabu-vm/WIN11_LESSONS.md`）。

- [x] バックアップ手順・スクリプト  
- [x] Win11 Bicep（兄弟 VM）  
- [x] 日本語化スクリプト  
- [x] Win11 試行セットアップ（Hello PIN は RDP 不可と判明）  
- [x] Win11 OS スナップショット（例: `vm-kabu-aqua-w11-osdisk-snap-20261213-0203`）  
- [ ] 必要ならスナップショットから再作成／案 B（スマホ QR パスキー）を本番で検証  
- [ ] Automation は旧 `vm-kabu-aqua` のまま  

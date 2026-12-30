/**
 * 日本株自動運用の条件カタログ（コスト画面・ログの共通番号）
 * /stocks（米国株）とは別。仮想通貨 Soluna と同型の番号付き整理。
 *
 * 分類:
 * - 組み込み（エンジン／分析で強制または強く反映）
 * - 信号（AI・テクニカル入力。単独では発注しない）
 * - 将来（データ源が未接続／不安定のためカタログのみ）
 */
import {
  STOCK_ALLOW_STOP_LOSS,
  STOCK_ATR_ACTIVE_RATIO,
  STOCK_AUDIT_PROMOTE_THRESHOLD,
  STOCK_CUMULATIVE_MAX_LOSS_YEN,
  STOCK_DAILY_MAX_LOSS_YEN,
  STOCK_DIP_MAX_RSI,
  STOCK_MOMENTUM_MIN_VOLUME_MULT,
  STOCK_PYRAMID_MIN_PROFIT_PCT,
  STOCK_DIP_MONTH_LOOKBACK,
  STOCK_DIP_NEAR_MONTH_PCT,
  STOCK_DIP_NEAR_WEEK_PCT,
  STOCK_DIP_BUY_SHARE_OF_WATCHES,
  STOCK_DIP_BUY_SHARE_WHEN_CROWDED,
  STOCK_DIP_WEEK_LOOKBACK,
  STOCK_HARD_STOP_LOSS_RATE,
  STOCK_HARD_TAKE_PROFIT_MULT,
  STOCK_LOT_SIZE,
  STOCK_MAX_ACTIVE_JP_WATCHES,
  STOCK_MAX_DAILY_BUY_YEN,
  STOCK_MAX_MEMO_CHALLENGER_WATCHES,
  STOCK_MAX_POSITION_PCT_OF_PRINCIPAL,
  STOCK_MAX_QTY_PER_ORDER,
  STOCK_MAX_SINGLE_ASSET_RATIO,
  STOCK_MAX_TRADE_YEN,
  STOCK_MEMO_CORE_PRIORITY_SLACK,
  STOCK_MIN_CASH_RATIO,
  STOCK_MONTHLY_MAX_LOSS_YEN,
  stockMonthlySellProfitTargetRate,
  stockMonthlySellProfitTargetYen,
  STOCK_PER_TRADE_MAX_LOSS_YEN,
  STOCK_PRINCIPAL_YEN,
  STOCK_RSI_OVERBOUGHT,
  STOCK_RSI_OVERSOLD,
  STOCK_SESSION_CLOSE_BLACKOUT_MIN,
  STOCK_SESSION_OPEN_BLACKOUT_MIN,
  STOCK_SMALL_INVEST_CASH_FLOOR_YEN,
  STOCK_SMALL_TRADE_YEN,
  STOCK_SOFT_STOP_LOSS_RATE,
  STOCK_VIX_BUY_BLOCK,
  STOCK_VOLUME_SPIKE_MULT,
  STOCK_WEEKLY_MAX_ROTATIONS,
  STOCK_WEEKLY_TARGET_ACTIVE_JP,
  STOCK_DAILY_HARVEST_SLATE_SIZE,
  STOCK_DAILY_HARVEST_MAX_REPLACEMENTS,
} from "@/lib/stock-trade-constants";

export type StockTradeRuleCategory =
  | "universe"
  | "risk"
  | "buy"
  | "sell"
  | "mode"
  | "signal"
  | "deferred";

export interface StockTradeRule {
  id: number;
  category: StockTradeRuleCategory;
  title: string;
  summary: string;
}

const pct = (rate: number) =>
  `${(rate * 100).toFixed(rate * 100 % 1 === 0 ? 0 : 1)}%`;
const yen = (n: number) => `${n.toLocaleString("ja-JP")}円`;

export const STOCK_TRADE_RULES: StockTradeRule[] = [
  {
    id: 1,
    category: "universe",
    title: "対象・分離",
    summary: `日本株・現物のみ（kabu）。元本目安 ${yen(STOCK_PRINCIPAL_YEN)}。米国株の「保有株」ページとは別系統。検証ポート 18081 から`,
  },
  {
    id: 2,
    category: "risk",
    title: "1インテント買付上限",
    summary: `1インテントあたり概算 ${yen(STOCK_MAX_TRADE_YEN)} まで（単元 ${STOCK_LOT_SIZE} 株）`,
  },
  {
    id: 3,
    category: "risk",
    title: "日次買付上限",
    summary: `JST 1日の買付シミュレーション合計 ${yen(STOCK_MAX_DAILY_BUY_YEN)} まで`,
  },
  {
    id: 4,
    category: "risk",
    title: "同一intentの再実行禁止",
    summary: "同じ日・同じ銘柄・同じ売買方向の dry-run/発注済は再生成しない",
  },
  {
    id: 5,
    category: "risk",
    title: "現金下限",
    summary: `証券余力の ${pct(STOCK_MIN_CASH_RATIO)} を現金として残し、それを下回る買いは見送り`,
  },
  {
    id: 6,
    category: "risk",
    title: "単一銘柄上限（ポジションサイジング）",
    summary: `1銘柄の想定時価は余力+保有概算の ${pct(STOCK_MAX_SINGLE_ASSET_RATIO)}、かつ元本の ${pct(STOCK_MAX_POSITION_PCT_OF_PRINCIPAL)} まで`,
  },
  {
    id: 7,
    category: "risk",
    title: "ウォッチ数上限",
    summary: `日本株アクティブウォッチは ${STOCK_MAX_ACTIVE_JP_WATCHES} 銘柄までをシミュレーション対象`,
  },
  {
    id: 42,
    category: "universe",
    title: "週末ユニバース自動シード",
    summary: `毎週末に固定候補を利確しやすさ（月次目標までの回転向き）＋News Search 適合で採点し、アクティブ目標 ${STOCK_WEEKLY_TARGET_ACTIVE_JP}・入れ替え最大 ${STOCK_WEEKLY_MAX_ROTATIONS}。単元不可は監視メモ。保有はローテアウトしない。コア銘柄は soft ローテで監視メモへ落とさない`,
  },
  {
    id: 45,
    category: "buy",
    title: "監視メモ好条件チャレンジ",
    summary: `非アクティブ（監視メモ）も最大 ${STOCK_MAX_MEMO_CHALLENGER_WATCHES} 銘柄まで分析し、買いシグナル優先度がアクティブ最良を上回るとき買い可。コアは優先度差 ≤${STOCK_MEMO_CORE_PRIORITY_SLACK} でも可。売りは保有があるときのみ`,
  },
  {
    id: 46,
    category: "buy",
    title: "少額でも安値1単元許可",
    summary: `少額投資モード(#21)でも安値ゾーン買い(#44)は1単元まで枠を引き上げ。単元コストが ${yen(STOCK_SMALL_TRADE_YEN)} を超えても余力内なら買える（4755対策）`,
  },
  {
    id: 43,
    category: "signal",
    title: "News Search 適合（ソフト）",
    summary:
      "深夜バッチの Works News Search ダイジェストを参照。銘柄タグ×カテゴリ/キーワード一致を週末スコア加点と日次買いの優先順に反映（ヒットなしでも欠測減点はしない）",
  },
  {
    id: 8,
    category: "buy",
    title: "AI買い + 強気／押し目部分解禁",
    summary: `ウォッチAIが buy＋強気、下降でも RSI≤${STOCK_RSI_OVERSOLD}＋週/月安値、または hold＋強気＋安値付近のとき買いインテント。安値ゾーン買い(#44)とは別枠で並走`,
  },
  {
    id: 44,
    category: "buy",
    title: "週次・月次安値ゾーン買い（件数上限）",
    summary: `週安値(${STOCK_DIP_WEEK_LOOKBACK}日)の ${pct(STOCK_DIP_NEAR_WEEK_PCT)} 以内、または月安値(${STOCK_DIP_MONTH_LOOKBACK}日)の ${pct(STOCK_DIP_NEAR_MONTH_PCT)} 以内、かつ RSI≤${STOCK_DIP_MAX_RSI}。採用枠はウォッチ数の約 ${pct(STOCK_DIP_BUY_SHARE_OF_WATCHES)}（floor）。安値候補が半数以上いる日は約 ${pct(STOCK_DIP_BUY_SHARE_WHEN_CROWDED)} に拡大・スコア順。少額モードでも1単元まで(#46)`,
  },
  {
    id: 9,
    category: "buy",
    title: "単元株",
    summary: `買付数量は ${STOCK_LOT_SIZE} 株単位。1単元未満は見送り`,
  },
  {
    id: 10,
    category: "buy",
    title: "余力チェック",
    summary: "直近 sync の株式余力で概算コストを賄えない買い見送り",
  },
  {
    id: 11,
    category: "sell",
    title: "硬利確（目標到達）",
    summary: `ウォッチ目標倍率（既定×${STOCK_HARD_TAKE_PROFIT_MULT}）到達で売り検討`,
  },
  {
    id: 12,
    category: "sell",
    title: "ソフト売り（AI sell）",
    summary: "ウォッチAIが sell のとき、保有があれば売りインテント",
  },
  {
    id: 13,
    category: "sell",
    title: "保有なしは売らない",
    summary: "証券同期の保有数量が 0 の銘柄は売りインテントを出さない",
  },
  {
    id: 14,
    category: "sell",
    title: "数量キャップ",
    summary: `1注文あたり最大 ${STOCK_MAX_QTY_PER_ORDER} 株（env KABU_MAX_QTY_PER_ORDER で上書き可）`,
  },
  {
    id: 15,
    category: "mode",
    title: "検証・dry-run 既定",
    summary:
      "KABU_ALLOW_LIVE_ORDERS=1 が無い限り sendorder しない。検証環境で実市場を見ながらログのみ",
  },
  {
    id: 16,
    category: "mode",
    title: "取引時間ゲート",
    summary: `東証セッション（9:00–11:30 / 12:30–15:30 JST）。寄り直後 ${STOCK_SESSION_OPEN_BLACKOUT_MIN} 分・大引け前 ${STOCK_SESSION_CLOSE_BLACKOUT_MIN} 分は禁止（#30）`,
  },
  {
    id: 17,
    category: "mode",
    title: "銘柄ホワイトリスト",
    summary: "KABU_SYMBOL_WHITELIST 指定時はその銘柄のみ（空なら全候補）",
  },
  {
    id: 18,
    category: "mode",
    title: "LIVE 二段ゲート",
    summary: "LIVE 時は取引パスワード必須。検証→本番ポート切替は明示的に行う",
  },
  {
    id: 19,
    category: "buy",
    title: "条件達成銘柄の同時シミュレーション",
    summary:
      "同じ時間帯に複数銘柄が買い/売り条件を満たしたら銘柄同士で競わせず、枠（日次・現金・単元・数量）の範囲で同時にインテント化",
  },
  {
    id: 20,
    category: "mode",
    title: "月次売り益目標",
    summary: `毎月の売り側実現益（税引前）の合計が ${yen(stockMonthlySellProfitTargetYen())} 以上を目標。2027年1月からは先月末の元本＋実現利益の4%以上。グラフ・達成率の基準。未達時は#50の少額刈り取りが動く`,
  },
  {
    id: 50,
    category: "sell",
    title: "月次少額利確エンジン",
    summary:
      "単元が回せて1%動で小利が取れる銘柄をアクティブに必ず1つ残す。当月の売り実現益が目標未満なら、その銘柄（月末・未売買時はプラス圏）を手数料負けしない最低益率以上で利確。平均取得がプラスでも直近14日の買いより安い売りは利確にしない。相場により利益は保証できない",
  },
  {
    id: 51,
    category: "buy",
    title: "少額・利益幅売買枠（毎日入替）",
    summary: `週次本隊とは別に、少額利確向きと利益幅向きを合わせて最大 ${STOCK_DAILY_HARVEST_SLATE_SIZE} 件の専用枠で管理。前日までの騰落・流動性で採点し、1日最大 ${STOCK_DAILY_HARVEST_MAX_REPLACEMENTS} 件まで入れ替え。押し目を残し過熱を外して的中率を上げる`,
  },
  {
    id: 52,
    category: "sell",
    title: "利益幅枠の利確",
    summary:
      "1%動でより大きな円利益が見込める銘柄帯での利確。少額回転枠と組み合わせ、月次の利益率と売買頻度を両立する",
  },
  {
    id: 21,
    category: "buy",
    title: "現金薄いときの少額投資",
    summary: `証券余力が ${yen(STOCK_SMALL_INVEST_CASH_FLOOR_YEN)} を下回っても売買は継続。買付は1インテント ${yen(STOCK_SMALL_TRADE_YEN)} までに縮小。ただし安値ゾーン(#44)は1単元まで例外(#46)。売りは通常どおり`,
  },
  {
    id: 22,
    category: "risk",
    title: "元本対比の過大建玉抑制",
    summary: `1回の買付概算が元本目安 ${yen(STOCK_PRINCIPAL_YEN)} の 70% を超えるインテントは見送り（集中リスク回避）`,
  },
  {
    id: 23,
    category: "mode",
    title: "監査AI",
    summary:
      "売買（dry-run含む）のたびに独立モデルが良い点・反省を記録。会話用モデルとは別系統",
  },
  {
    id: 24,
    category: "mode",
    title: "反省の条件昇格",
    summary: `同じ反省・良い点が月内で ${STOCK_AUDIT_PROMOTE_THRESHOLD} 回以上続いたら、運用バイアス／条件候補に自動追加して次回判断に反映`,
  },
  // --- リスク管理（今回追加・必須） ---
  {
    id: 25,
    category: "sell",
    title: "ハード損切り（現在オフ）",
    summary: `STOCK_ALLOW_STOP_LOSS=${STOCK_ALLOW_STOP_LOSS}。余剰・利益が乏しい局面では損切しない。再有効時のみ保有1年超かつ概ね -25% 以下。建玉サイジング参考値 ${pct(STOCK_HARD_STOP_LOSS_RATE)} は残置`,
  },
  {
    id: 26,
    category: "sell",
    title: "ソフト損切り（現在オフ）",
    summary: `損切オフ中は発動しない。再有効時のみ保有1年超かつ深い含み損（目安 ${pct(STOCK_SOFT_STOP_LOSS_RATE)}）。プラス圏の利確とは別`,
  },
  {
    id: 27,
    category: "risk",
    title: "1日最大損失（監視のみ）",
    summary: `当日の実現損失合計 ${yen(STOCK_DAILY_MAX_LOSS_YEN)} は監視ログ用。到達しても新規売買は止めない（利益優先）`,
  },
  {
    id: 28,
    category: "signal",
    title: "テクニカル指標（EMA中心）",
    summary: `EMA5/25/75・ゴールデン/デッド・パーフェクトオーダー・RSI（≥${STOCK_RSI_OVERBOUGHT}/≤${STOCK_RSI_OVERSOLD}）・BBスクイーズ→拡大ブレイク・ATR拡大(≥${STOCK_ATR_ACTIVE_RATIO})・MACDを日足から算出。短期エントリ＋中長期フィルタの二段近似`,
  },
  {
    id: 48,
    category: "buy",
    title: "出来高確認付きモメンタム買い",
    summary: `EMAクロス／BB上限ブレイク／パーフェクトオーダーは、出来高が過去5日平均の ${STOCK_MOMENTUM_MIN_VOLUME_MULT} 倍以上のときだけ買い（ダマシ低減）。含み益≥${STOCK_PYRAMID_MIN_PROFIT_PCT}%＋パーフェクトオーダーは買い増し可`,
  },
  {
    id: 49,
    category: "deferred",
    title: "板インバランス・分足（未接続）",
    summary:
      "板の厚み・1分/5分足は kabu 板APIと安定イントラデイ源が無いため未強制。現状は日足EMA75を長期、EMA5/25を短期エントリの近似とする",
  },
  {
    id: 29,
    category: "mode",
    title: "市場環境ゲート（地合い）",
    summary: `VIX≥${STOCK_VIX_BUY_BLOCK} または日経平均が概ね -2.5% 以下の急落地合いでは新規買い見送り。S&P・ナスダック・USD/JPY は参考ログ`,
  },
  {
    id: 30,
    category: "mode",
    title: "寄り・引けの時間帯制限",
    summary: `寄り付き直後 ${STOCK_SESSION_OPEN_BLACKOUT_MIN} 分・大引け前 ${STOCK_SESSION_CLOSE_BLACKOUT_MIN} 分は発注窓のみ閉じる（UIのザラ場中表示は 15:30 まで維持。市場外と偽らない）`,
  },
  {
    id: 31,
    category: "buy",
    title: "出来高スパイク警戒",
    summary: `当日出来高が過去5日平均の ${STOCK_VOLUME_SPIKE_MULT} 倍以上かつ下落中は新規買い見送り（約定・需給リスク）`,
  },
  {
    id: 32,
    category: "signal",
    title: "ファンダメンタルズ（参考入力）",
    summary:
      "取得できた PER / PBR / 配当利回りをAI解説と判定理由に添付。同業比較や自己資本比率の硬ゲートはデータ安定化まで行わない",
  },
  {
    id: 33,
    category: "buy",
    title: "決算ニュース回避（暫定）",
    summary:
      "直近ニュース見出しに「決算」「業績」等がある銘柄は新規買いを様子見へ（厳密な発表日カレンダーは将来 #36）",
  },
  {
    id: 34,
    category: "signal",
    title: "ニュース・センチメント（ソフト）",
    summary:
      "価格変動コンテキストのニュースをAI解説に渡し、ポジ/ネガを自然言語で補足。数値スコアの硬ゲートは未実装（トークンコスト優先）",
  },
  // --- 将来（カタログ明示・未強制） ---
  {
    id: 35,
    category: "deferred",
    title: "売買スプレッド（板）",
    summary:
      "最良気配の差が広い銘柄はエントリー禁止 — kabu 板APIの安定取得後に組み込み予定。現状は未強制",
  },
  {
    id: 36,
    category: "deferred",
    title: "決算発表カレンダー",
    summary:
      "発表 N 日前からポジション非保有 — 信頼できるJP決算カレンダー連携後に硬ゲート化。暫定は #33",
  },
  {
    id: 37,
    category: "deferred",
    title: "信用残（買い残・売り残）",
    summary:
      "将来の決済売り圧力の監視 — 無料で安定した信用残フィードが無いため未強制",
  },
  {
    id: 38,
    category: "deferred",
    title: "EPS成長・自己資本比率の硬ゲート",
    summary:
      "コンセンサス超えや財務健全性の数値ゲート — 安定したファンダAPI確保後。現状は #32 の参考表示のみ",
  },
  // --- 3層ガードレール（添付設計） ---
  {
    id: 39,
    category: "risk",
    title: "第1層: 1取引あたり建玉上限",
    summary: `想定損失 ${yen(STOCK_PER_TRADE_MAX_LOSS_YEN)} を超えないよう建玉サイズを制限（サイジング）。即時損切りトリガには使わない`,
  },
  {
    id: 40,
    category: "risk",
    title: "第2層: 1ヶ月の損失監視",
    summary: `当月の実現損失合計が ${yen(STOCK_MONTHLY_MAX_LOSS_YEN)}（45万円）以上なら警告表示のみ。自動売買は停止しない`,
  },
  {
    id: 41,
    category: "risk",
    title: "第3層: 通算損失監視",
    summary: `通算の実現損失が ${yen(STOCK_CUMULATIVE_MAX_LOSS_YEN)} 以上なら警告表示のみ。全決済・権限停止はしない`,
  },
  {
    id: 47,
    category: "sell",
    title: "利確優先・損切り停止",
    summary: `プラス圏のみ利確可。買ってすぐの赤字売りは禁止。STOCK_ALLOW_STOP_LOSS=${STOCK_ALLOW_STOP_LOSS}（今は損切しない）`,
  },
];

export function stockTradeRuleById(id: number): StockTradeRule | undefined {
  return STOCK_TRADE_RULES.find((r) => r.id === id);
}

export function stockCategoryLabelJa(category: StockTradeRuleCategory): string {
  switch (category) {
    case "universe":
      return "対象";
    case "risk":
      return "リスク上限";
    case "buy":
      return "買い条件";
    case "sell":
      return "売り条件";
    case "mode":
      return "運用モード";
    case "signal":
      return "AI・信号入力";
    case "deferred":
      return "将来（未強制）";
    default:
      return category;
  }
}

export function formatStockTradeReasonWithRules(
  reason: string,
  ruleIds?: number[] | null,
): string {
  const ids =
    ruleIds && ruleIds.length > 0
      ? [...new Set(ruleIds)].sort((a, b) => a - b)
      : [];
  const idLabel = ids.length > 0 ? ids.map((id) => `#${id}`).join("+") : null;
  if (idLabel && reason) return `${idLabel} · ${reason}`;
  if (idLabel) return idLabel;
  return reason || "—";
}

export function stockTradeRulesForApi(
  now: Date = new Date(),
  lastMonthTotalYen?: number,
) {
  const targetYen = stockMonthlySellProfitTargetYen(now, lastMonthTotalYen);
  const targetRate = stockMonthlySellProfitTargetRate(now);
  const from2027 = targetRate >= 0.04;
  return STOCK_TRADE_RULES.map((rule) => ({
    id: rule.id,
    category: rule.category,
    categoryLabel: stockCategoryLabelJa(rule.category),
    title: rule.title,
    summary:
      rule.id === 20
        ? from2027
          ? `毎月の売り側実現益（税引前）の合計が、先月末の元本＋実現利益 ${yen(lastMonthTotalYen && lastMonthTotalYen > 0 ? lastMonthTotalYen : STOCK_PRINCIPAL_YEN)} の ${(targetRate * 100).toFixed(0)}% 以上（${yen(targetYen)}）を目標。グラフ・達成率の基準。未達時は#50の少額刈り取りが動く`
          : `毎月の売り側実現益（税引前）の合計が元本 ${yen(STOCK_PRINCIPAL_YEN)} に対し ${yen(targetYen)}（${(targetRate * 100).toFixed(2)}%）以上を目標。グラフ・達成率の基準。未達時は#50の少額刈り取りが動く`
        : rule.summary,
  }));
}

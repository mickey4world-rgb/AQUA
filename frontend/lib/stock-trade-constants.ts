/**
 * 日本株・自動資産運用（kabu）定数。
 * /stocks（米国株）とは別系統。検証 dry-run 既定。
 */
export const STOCK_LOT_SIZE = 100;

/** 運用元本の目安（円） */
export const STOCK_PRINCIPAL_YEN = 800_000;

/**
 * 月次売り益目標。
 * 2026年12月まで: 元本 × 2%（80万なら 16,000円/月）。
 * 2027年1月以降: 先月末の（元本＋累積実現利益）× 4% 以上。税引前。
 * 損益ゼロなら 80万 × 4% = 32,000円。
 */
export const STOCK_MONTHLY_SELL_PROFIT_TARGET_RATE = 0.02;

export const STOCK_MONTHLY_SELL_PROFIT_TARGET_YEN = Math.round(
  STOCK_PRINCIPAL_YEN * STOCK_MONTHLY_SELL_PROFIT_TARGET_RATE,
);

/** 2027年1月以降の月次売り益目標比率（先月末残高に対する） */
export const STOCK_MONTHLY_SELL_PROFIT_TARGET_FROM_2027_01_RATE = 0.04;

export function jstYearMonth(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "2-digit",
  }).format(now);
}

/** 当月の売り益目標。実現損益は税引前。2027-01 から先月末残高の 4% 以上。 */
export function stockMonthlySellProfitTargetYen(
  now: Date = new Date(),
  lastMonthTotalYen: number = STOCK_PRINCIPAL_YEN,
): number {
  if (jstYearMonth(now) >= "2027-01") {
    const base =
      lastMonthTotalYen > 0 ? lastMonthTotalYen : STOCK_PRINCIPAL_YEN;
    return Math.ceil(
      base * STOCK_MONTHLY_SELL_PROFIT_TARGET_FROM_2027_01_RATE,
    );
  }
  return STOCK_MONTHLY_SELL_PROFIT_TARGET_YEN;
}

export function stockMonthlySellProfitTargetRate(now: Date = new Date()): number {
  if (jstYearMonth(now) >= "2027-01") {
    return STOCK_MONTHLY_SELL_PROFIT_TARGET_FROM_2027_01_RATE;
  }
  return STOCK_MONTHLY_SELL_PROFIT_TARGET_RATE;
}

/** 1インテントあたり買付概算上限（円）— 通常モード */
export const STOCK_MAX_TRADE_YEN = 500_000;

/** 現金がこの額を下回ったら少額投資モード（#21） */
export const STOCK_SMALL_INVEST_CASH_FLOOR_YEN = 300_000;

/** 少額投資モード時の1インテント上限（円） */
export const STOCK_SMALL_TRADE_YEN = 50_000;

/**
 * 安値ゾーン買い(#44)は少額モードでも「1単元まで」許可する。
 * 例: 4755 が約6.6万/単元でも、現金が余力内なら1単元は組める。
 */
export const STOCK_SMALL_DIP_ALLOW_ONE_LOT = true;

/** JST 1日あたりの買付シミュレーション合計上限（円） */
export const STOCK_MAX_DAILY_BUY_YEN = 600_000;

/** 余力のうち常に残す現金比率（買付後） */
export const STOCK_MIN_CASH_RATIO = 0.15;

/** 1銘柄の時価が（余力+保有概算）に占める上限 */
export const STOCK_MAX_SINGLE_ASSET_RATIO = 0.35;

/** 1銘柄への投入が元本に占める上限（ポジションサイジング明示） */
export const STOCK_MAX_POSITION_PCT_OF_PRINCIPAL = 0.35;

/** 日本株アクティブウォッチ上限 */
export const STOCK_MAX_ACTIVE_JP_WATCHES = 20;

/**
 * 監視メモ（非アクティブ）から買い挑戦として分析する上限。
 * アクティブより好条件のときだけ買いインテント対象になる。
 */
export const STOCK_MAX_MEMO_CHALLENGER_WATCHES = 12;

/** bridge 1注文あたり株数上限 */
export const STOCK_MAX_QTY_PER_ORDER = 200;

/** ハード利確: ウォッチ目標倍率 */
export const STOCK_HARD_TAKE_PROFIT_MULT = 1.2;

/** ハード損切り: 取得単価からの下落率（建玉サイジング参考。売りトリガには使わない） */
export const STOCK_HARD_STOP_LOSS_RATE = -0.08;

/** ソフト損切り: 参考閾値（売りトリガには使わない） */
export const STOCK_SOFT_STOP_LOSS_RATE = -0.05;

/**
 * 自動損切りの許可。false = 余剰・利益が乏しい局面では損切しない（利確のみ）。
 * 1年超の深い含み損例外もオフ。再有効化は明示的に true へ。
 */
export const STOCK_ALLOW_STOP_LOSS = false;

/** モメンタム買い（EMAクロス／BBブレイク）に必要な出来高倍率（過去5日平均比） */
export const STOCK_MOMENTUM_MIN_VOLUME_MULT = 1.5;

/** ATR が直前比この倍率以上ならボラ拡大＝売買活発化バイアス */
export const STOCK_ATR_ACTIVE_RATIO = 1.25;

/** パーフェクトオーダー時のピラミッディング（含み益の買い増し）最低含み益率 */
export const STOCK_PYRAMID_MIN_PROFIT_PCT = 2;

/**
 * 1日の実現損失がこの額に達したら新規買い停止（硬損切り売りは例外）。
 * 元本の 1.5% ≈ 12,000円
 */
export const STOCK_DAILY_MAX_LOSS_YEN = Math.round(STOCK_PRINCIPAL_YEN * 0.015);

/**
 * 第1層ガードレール: 1取引あたり最大損失（円）— 建玉サイジング用。
 * 建玉上限 ≈ この額 / |硬損切り率|（8%なら 25,000 → 約 312,500円）。
 * ※売り損切りトリガには使わない（損切りは保有1年超のみ・stock-sell-policy）。
 */
export const STOCK_PER_TRADE_MAX_LOSS_YEN = 25_000;

/**
 * 第2層: 1ヶ月の実現損失の監視上限（円）。
 * ユーザー契約: **45万円**（旧 4.5万円は誤り）。
 * 到達しても自動売買は止めない（警告のみ）。利確優先・損切りは1年超のみ。
 */
export const STOCK_MONTHLY_MAX_LOSS_YEN = 450_000;

/**
 * 第3層: 通算実現損失の監視上限（円）。
 * 到達しても全決済・権限停止はしない（警告のみ）。「売買を止める」は禁止。
 */
export const STOCK_CUMULATIVE_MAX_LOSS_YEN = 800_000;

/** 寄り付き直後・大引け間際の取引禁止（分） */
export const STOCK_SESSION_OPEN_BLACKOUT_MIN = 15;
export const STOCK_SESSION_CLOSE_BLACKOUT_MIN = 15;

/** VIX がこの値以上なら新規買い見送り */
export const STOCK_VIX_BUY_BLOCK = 30;

/** 出来高スパイク: 過去5日平均に対する倍率以上で要注意 */
export const STOCK_VOLUME_SPIKE_MULT = 2.5;

/** RSI 過熱 */
export const STOCK_RSI_OVERBOUGHT = 70;
/** #8 部分解禁の売られすぎ判定（旧 30 → 押し目買いが増えにくい） */
export const STOCK_RSI_OVERSOLD = 35;

/**
 * 安値ゾーン買い（週次・月次の押し目拾い）。
 * 従来の「上昇トレンド＋buy」(#8)と並走。固定件数ではなく、
 * 当日分析対象ウォッチ数に対する割合で安値枠を抑え、残りは #8 のみで判断する。
 */
/** 週次安値の参照日数（営業日） */
export const STOCK_DIP_WEEK_LOOKBACK = 5;
/** 月次安値の参照日数（営業日） */
export const STOCK_DIP_MONTH_LOOKBACK = 20;
/** 週次安値からの許容乖離（旧 2% → 候補が消えにくく） */
export const STOCK_DIP_NEAR_WEEK_PCT = 0.035;
/** 月次安値からの許容乖離 */
export const STOCK_DIP_NEAR_MONTH_PCT = 0.045;
/** 安値買いを許可する RSI 上限（旧 45 は候補がほぼ消える日が多かった） */
export const STOCK_DIP_MAX_RSI = 52;
/**
 * 安値ゾーン買いの枠 = floor(当日ウォッチ数 × この割合)。
 * 例: 4銘柄 → 安値最大2・残り2は従来#8のみ。件数そのものに固定しない。
 */
export const STOCK_DIP_BUY_SHARE_OF_WATCHES = 0.65;

/**
 * 安値候補がウォッチの半分以上いる「混み日」は枠を広げる。
 * 例: 4銘柄中3候補 → floor(4×0.75)=3。
 */
export const STOCK_DIP_BUY_SHARE_WHEN_CROWDED = 0.75;

/** 混み日判定: eligibleCount / watchCount がこの以上 */
export const STOCK_DIP_CROWDED_ELIGIBLE_RATIO = 0.5;

/**
 * 当日の分析対象ウォッチ数から、安値ゾーン買いの採用上限を求める。
 * @param eligibleCount 渡すと候補が多い日は枠を 75% に拡大
 */
export function maxDipBuysForWatchCount(
  watchCount: number,
  eligibleCount?: number,
): number {
  if (!(watchCount > 0)) return 0;
  const crowded =
    eligibleCount != null &&
    eligibleCount > 0 &&
    eligibleCount / watchCount >= STOCK_DIP_CROWDED_ELIGIBLE_RATIO;
  const share = crowded
    ? STOCK_DIP_BUY_SHARE_WHEN_CROWDED
    : STOCK_DIP_BUY_SHARE_OF_WATCHES;
  return Math.floor(watchCount * share);
}

/**
 * 監視メモ(#45): コア銘柄はアクティブ最良との差がこの以内なら買い可。
 * 厳密な「上回る」だと memo コアが永遠に買えないことがある。
 */
export const STOCK_MEMO_CORE_PRIORITY_SLACK = 30;

export const STOCK_SOFT_SELL_VIA_AI = true;

/** 監査AI: 同因が月内この回数以上で条件候補に昇格 */
export const STOCK_AUDIT_PROMOTE_THRESHOLD = 2;

/** 折れ線に残す日次ポイント上限 */
export const STOCK_MAX_EQUITY_POINTS = 120;

/**
 * 週末ユニバース見直し: アクティブ目標数（#7 の上限以下）。
 * 利確しやすい単元買い銘柄をこの件数前後に保つ。
 */
export const STOCK_WEEKLY_TARGET_ACTIVE_JP = 8;

/** 週末1回あたりの入れ替え上限（deactivate + activate の組） */
export const STOCK_WEEKLY_MAX_ROTATIONS = 3;

/** 週次採点で「過熱」とみなす直近騰落率（%）— 追撃より押し目待ち */
export const STOCK_WEEKLY_OVERHEAT_CHANGE_PCT = 8;

/**
 * 少額売買専用枠（月次エンジン）。
 * 週次アクティブ本隊とは別。前日までの値動きで毎日入れ替え、的中しやすい押し目を残す。
 */
export const STOCK_DAILY_HARVEST_SLATE_SIZE = 10;

/** 1日あたりの入れ替え上限（全部入れ替え禁止＝継続学習） */
export const STOCK_DAILY_HARVEST_MAX_REPLACEMENTS = 4;

/** ウォッチ memo に付ける枠ラベル（UI・監査用） */
export const STOCK_DAILY_HARVEST_MEMO_TAG = "[少額売買枠]";

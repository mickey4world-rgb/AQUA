/**
 * Soluna 資産運用・BOINC の運用分析レポート（コストダッシュボード用）
 */
import { isBitFlyerEnabled } from "@/lib/server/soluna-asset-trade";
import { clampMonthlyTargetYen } from "@/lib/soluna-asset-trade-constants";
import { buildSolunaNoteOpsReport } from "@/lib/server/soluna-note-stats";
import {
  getSystemAssets,
  getSystemSettlement,
  listSystemBoincRuns,
} from "@/lib/server/soluna-system-store";
import type {
  SolunaOpsAnalyticsReport,
  SolunaOpsDaySummary,
  SolunaOpsHourBucket,
  SolunaOpsProductMonthStat,
  SolunaOpsTradeLessonRow,
  SolunaOpsTradeRow,
} from "@/lib/types/analytics";
import type { SolunaTradeProduct, SolunaTradeRecord } from "@/lib/types/soluna";
import {
  HARD_TAKE_PROFIT_RATE,
  SOFT_TAKE_PROFIT_RATE,
} from "@/lib/soluna-asset-trade-constants";
import { resolveAvgBuyPriceYen } from "@/lib/soluna-avg-buy-price";
import { buildEquityPerformance } from "@/lib/soluna-equity-performance";
import { buildSolunaProductTradeLedger } from "@/lib/soluna-product-trade-ledger";
import {
  SOLUNA_TRADE_RULES,
  categoryLabelJa,
  formatTradeReasonWithRules,
  inferRuleIdsFromLegacyReason,
} from "@/lib/soluna-trade-rules";

const PRODUCT_LABELS: Record<string, string> = {
  BTC_JPY: "BTC",
  ETH_JPY: "ETH",
  XRP_JPY: "XRP",
  XLM_JPY: "XLM",
};

async function fetchPublicLtp(product: string): Promise<number> {
  try {
    const res = await fetch(`https://api.bitflyer.com/v1/ticker?product_code=${product}`, {
      cache: "no-store",
    });
    if (!res.ok) return 0;
    const data = (await res.json()) as { ltp?: number };
    return typeof data.ltp === "number" && data.ltp > 0 ? data.ltp : 0;
  } catch {
    return 0;
  }
}

function productKey(t: SolunaTradeRecord): string {
  return t.product ?? "BTC_JPY";
}

function summarizeProductMonth(
  monthTrades: SolunaTradeRecord[],
  allTrades: SolunaTradeRecord[],
  product: SolunaTradeProduct,
  held: number,
  priceYen: number,
  totalYen: number,
): SolunaOpsProductMonthStat {
  const rows = monthTrades.filter((t) => productKey(t) === product);
  const buys = rows.filter((t) => t.side === "BUY");
  const sells = rows.filter((t) => t.side === "SELL");
  const valueYen = Math.round(held * priceYen);
  const resolved = resolveAvgBuyPriceYen({
    trades: allTrades,
    product,
    held,
    markPriceYen: priceYen,
  });
  const avgBuyPriceYen = resolved.avgBuyPriceYen;
  const targetSellSoftYen =
    avgBuyPriceYen != null ? Math.round(avgBuyPriceYen * (1 + SOFT_TAKE_PROFIT_RATE)) : null;
  const targetSellHardYen =
    avgBuyPriceYen != null ? Math.round(avgBuyPriceYen * (1 + HARD_TAKE_PROFIT_RATE)) : null;
  const costBasisYen =
    avgBuyPriceYen != null && held > 0 ? Math.round(held * avgBuyPriceYen) : null;
  const expectedProfitSoftYen =
    targetSellSoftYen != null && costBasisYen != null
      ? Math.round(held * targetSellSoftYen) - costBasisYen
      : null;
  const expectedProfitHardYen =
    targetSellHardYen != null && costBasisYen != null
      ? Math.round(held * targetSellHardYen) - costBasisYen
      : null;
  return {
    product,
    label: PRODUCT_LABELS[product] ?? product.replace("_JPY", ""),
    buyYen: buys.reduce((s, t) => s + (t.sizeJpy ?? 0), 0),
    sellYen: sells.reduce((s, t) => s + (t.sizeJpy ?? 0), 0),
    buyCount: buys.length,
    sellCount: sells.length,
    realizedPnlYen: sells.reduce((s, t) => s + (t.realizedPnlJpy ?? 0), 0),
    held,
    valueYen,
    priceYen,
    allocationPct: totalYen > 0 ? Math.round((valueYen / totalYen) * 1000) / 10 : 0,
    avgBuyPriceYen: avgBuyPriceYen != null ? Math.round(avgBuyPriceYen) : null,
    avgBuyEstimated: resolved.avgBuyEstimated,
    targetSellSoftYen,
    targetSellHardYen,
    expectedProfitSoftYen,
    expectedProfitHardYen,
  };
}

function monthLabelJa(month: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(month);
  if (!match) return month;
  return `${Number(match[1])}年${Number(match[2])}月`;
}

function inMonth(iso: string, month: string): boolean {
  return iso.slice(0, 7) === month;
}

/** JST の YYYY-MM-DD */
function jstDateKey(isoOrDate: string | Date): string {
  const d = typeof isoOrDate === "string" ? new Date(isoOrDate) : isoOrDate;
  return new Date(d.getTime() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function jstHour(iso: string): number {
  const d = new Date(iso);
  return new Date(d.getTime() + 9 * 60 * 60 * 1000).getUTCHours();
}

function shiftJstDateKey(dateKey: string, deltaDays: number): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const utc = Date.UTC(y!, m! - 1, d! + deltaDays);
  return new Date(utc).toISOString().slice(0, 10);
}

function dateLabelJa(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  return `${m}月${d}日`;
}

function toTradeRow(t: SolunaTradeRecord): SolunaOpsTradeRow {
  const ruleIds =
    t.ruleIds && t.ruleIds.length > 0
      ? t.ruleIds
      : inferRuleIdsFromLegacyReason(t.reasonDetail || t.reason);
  return {
    id: t.id,
    createdAt: t.createdAt,
    side: t.side,
    product: t.product ?? "BTC_JPY",
    sizeJpy: t.sizeJpy,
    priceBtc: t.priceBtc,
    realizedPnlJpy: t.realizedPnlJpy,
    reason: t.reason,
    ruleIds,
    reasonDetail: t.reasonDetail ?? null,
    reasonLabel: formatTradeReasonWithRules(t.reasonDetail || t.reason, ruleIds),
    briefingId: t.briefingId,
  };
}

function summarizeDay(dateKey: string, trades: SolunaTradeRecord[]): SolunaOpsDaySummary {
  const buyTrades = trades.filter((t) => t.side === "BUY");
  const sellTrades = trades.filter((t) => t.side === "SELL");
  const products = [...new Set(trades.map((t) => (t.product ?? "BTC_JPY").replace("_JPY", "")))];
  return {
    date: dateKey,
    label: dateLabelJa(dateKey),
    tradeCount: trades.length,
    buyYen: buyTrades.reduce((s, t) => s + (t.sizeJpy ?? 0), 0),
    sellYen: sellTrades.reduce((s, t) => s + (t.sizeJpy ?? 0), 0),
    realizedPnlYen: sellTrades.reduce((s, t) => s + (t.realizedPnlJpy ?? 0), 0),
    buyCount: buyTrades.length,
    sellCount: sellTrades.length,
    products,
  };
}

function buildHourlyBuckets(
  trades: SolunaTradeRecord[],
  options: { fillAllHours: boolean },
): SolunaOpsHourBucket[] {
  const byHour = new Map<number, SolunaOpsHourBucket>();

  const ensure = (hour: number): SolunaOpsHourBucket => {
    let bucket = byHour.get(hour);
    if (!bucket) {
      bucket = {
        hour,
        label: `${String(hour).padStart(2, "0")}時`,
        tradeCount: 0,
        buyYen: 0,
        sellYen: 0,
        realizedPnlYen: 0,
        actions: [],
      };
      byHour.set(hour, bucket);
    }
    return bucket;
  };

  if (options.fillAllHours) {
    for (let h = 0; h < 24; h++) ensure(h);
  }

  const sorted = [...trades].sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
  );

  for (const t of sorted) {
    const hour = jstHour(t.createdAt);
    const bucket = ensure(hour);
    bucket.tradeCount += 1;
    if (t.side === "BUY") bucket.buyYen += t.sizeJpy ?? 0;
    if (t.side === "SELL") {
      bucket.sellYen += t.sizeJpy ?? 0;
      bucket.realizedPnlYen += t.realizedPnlJpy ?? 0;
    }
    const time = new Date(t.createdAt).toLocaleTimeString("ja-JP", {
      timeZone: "Asia/Tokyo",
      hour: "2-digit",
      minute: "2-digit",
    });
    bucket.actions.push({
      time,
      side: t.side,
      product: (t.product ?? "BTC_JPY").replace("_JPY", ""),
      sizeJpy: t.sizeJpy ?? 0,
      reason: t.reason,
      reasonLabel: formatTradeReasonWithRules(
        t.reasonDetail || t.reason,
        t.ruleIds && t.ruleIds.length > 0
          ? t.ruleIds
          : inferRuleIdsFromLegacyReason(t.reasonDetail || t.reason),
      ),
    });
  }

  return [...byHour.values()].sort((a, b) => a.hour - b.hour);
}

export type BuildSolunaOpsOptions = {
  /** true: 公開板で価格を補完（バッチ更新時） */
  refreshLivePrices?: boolean;
  /** true: Note PV/詳細を取得（バッチ更新時） */
  includeLiveNoteStats?: boolean;
};

export async function buildSolunaOpsAnalyticsReport(
  month: string,
  options: BuildSolunaOpsOptions = {},
): Promise<SolunaOpsAnalyticsReport> {
  const refreshLivePrices = options.refreshLivePrices === true;
  const includeLiveNoteStats = options.includeLiveNoteStats === true;

  const [assets, settlement, boincRuns, note] = await Promise.all([
    getSystemAssets(),
    getSystemSettlement(),
    listSystemBoincRuns(90),
    buildSolunaNoteOpsReport(month, { includeLiveStats: includeLiveNoteStats }),
  ]);

  const allTrades = assets?.trades ?? [];
  const monthTrades = allTrades.filter((t) => inMonth(t.createdAt, month));
  const monthBuyYen = monthTrades
    .filter((t) => t.side === "BUY")
    .reduce((s, t) => s + (t.sizeJpy ?? 0), 0);
  const monthSellYen = monthTrades
    .filter((t) => t.side === "SELL")
    .reduce((s, t) => s + (t.sizeJpy ?? 0), 0);
  const monthRealizedPnlYen = monthTrades
    .filter((t) => t.side === "SELL")
    .reduce((s, t) => s + (t.realizedPnlJpy ?? 0), 0);

  const todayKey = jstDateKey(new Date());
  const yesterdayKey = shiftJstDateKey(todayKey, -1);
  const todayTrades = allTrades.filter((t) => jstDateKey(t.createdAt) === todayKey);
  const yesterdayTrades = allTrades.filter((t) => jstDateKey(t.createdAt) === yesterdayKey);

  // 画面表示時は台帳価格を優先。バッチ更新時、または台帳に価格が無いときだけ公開板へ。
  let liveBtc = 0;
  let liveEth = 0;
  let liveXrp = 0;
  let liveXlm = 0;
  const hasLedgerPrices =
    (assets?.btcPriceYen ?? 0) > 0 ||
    (assets?.ethPriceYen ?? 0) > 0 ||
    (assets?.xrpPriceYen ?? 0) > 0 ||
    (assets?.xlmPriceYen ?? 0) > 0;

  if (refreshLivePrices || !hasLedgerPrices) {
    [liveBtc, liveEth, liveXrp, liveXlm] = await Promise.all([
      fetchPublicLtp("BTC_JPY"),
      fetchPublicLtp("ETH_JPY"),
      fetchPublicLtp("XRP_JPY"),
      fetchPublicLtp("XLM_JPY"),
    ]);
  }

  const btcPrice = (assets?.btcPriceYen && assets.btcPriceYen > 0 ? assets.btcPriceYen : liveBtc) || 0;
  const ethPrice = (assets?.ethPriceYen && assets.ethPriceYen > 0 ? assets.ethPriceYen : liveEth) || 0;
  const xrpPrice = (assets?.xrpPriceYen && assets.xrpPriceYen > 0 ? assets.xrpPriceYen : liveXrp) || 0;
  const xlmPrice = (assets?.xlmPriceYen && assets.xlmPriceYen > 0 ? assets.xlmPriceYen : liveXlm) || 0;
  const btcHeld = assets?.btcHeld ?? 0;
  const ethHeld = assets?.ethHeld ?? 0;
  const xrpHeld = assets?.xrpHeld ?? 0;
  const xlmHeld = assets?.xlmHeld ?? 0;
  const cashYen = assets?.cashYen ?? 0;
  const btcValueYen = Math.round(btcHeld * btcPrice);
  const ethValueYen = Math.round(ethHeld * ethPrice);
  const xrpValueYen = Math.round(xrpHeld * xrpPrice);
  const xlmValueYen = Math.round(xlmHeld * xlmPrice);
  const markedTotalYen = Math.round(
    cashYen + btcValueYen + ethValueYen + xrpValueYen + xlmValueYen,
  );
  const totalYen = markedTotalYen > 0 ? markedTotalYen : (assets?.totalYen ?? 0);
  const previousTotalYen = assets?.previousTotalYen ?? totalYen;
  const monthlyTarget = Math.max(
    1,
    clampMonthlyTargetYen(assets?.monthlyTargetYen ?? 0),
  );
  const monthlyPnl = assets?.monthlyRealizedPnlYen ?? 0;
  const pct = (part: number) => (totalYen > 0 ? Math.round((part / totalYen) * 1000) / 10 : 0);

  const byProduct: SolunaOpsProductMonthStat[] = [
    summarizeProductMonth(monthTrades, allTrades, "BTC_JPY", btcHeld, btcPrice, totalYen),
    summarizeProductMonth(monthTrades, allTrades, "ETH_JPY", ethHeld, ethPrice, totalYen),
    summarizeProductMonth(monthTrades, allTrades, "XRP_JPY", xrpHeld, xrpPrice, totalYen),
    summarizeProductMonth(monthTrades, allTrades, "XLM_JPY", xlmHeld, xlmPrice, totalYen),
  ];

  const tradeLessons: SolunaOpsTradeLessonRow[] = [...(assets?.tradeLessons ?? [])]
    .slice(-8)
    .reverse()
    .map((l) => ({
      id: l.id,
      createdAt: l.createdAt,
      decisionAction: l.decisionAction,
      verdict: l.verdict,
      summary: l.summary,
      reflections: l.reflections ?? [],
      praises: l.praises ?? [],
      model: l.model,
      provider: l.provider,
    }));

  const monthBoinc = boincRuns.filter((r) => inMonth(r.createdAt, month));
  const sumPlanned = (runs: typeof boincRuns) =>
    runs.reduce((s, r) => s + (r.minutes ?? 0), 0);
  const sumActual = (runs: typeof boincRuns) =>
    runs.reduce((s, r) => s + (r.result?.runMinutesActual ?? 0), 0);
  const sumCredit = (runs: typeof boincRuns) =>
    runs.reduce((s, r) => s + (r.result?.creditGranted ?? 0), 0);
  const sumTasks = (runs: typeof boincRuns) =>
    runs.reduce((s, r) => s + (r.result?.tasksCompleted ?? 0), 0);

  return {
    month,
    monthLabel: monthLabelJa(month),
    bitFlyerConfigured: isBitFlyerEnabled(),
    updatedAt: assets?.updatedAt ?? settlement?.updatedAt ?? note.latestPublishedAt,
    assets: assets
      ? {
          status: assets.status,
          sleepMode: assets.sleepMode,
          battleMode: assets.battleMode ?? "defense",
          principalYen: assets.principalYen ?? 100_000,
          totalYen,
          cashYen,
          btcHeld,
          ethHeld,
          xrpHeld,
          xlmHeld,
          btcPriceYen: btcPrice,
          ethPriceYen: ethPrice,
          xrpPriceYen: xrpPrice,
          xlmPriceYen: xlmPrice,
          btcValueYen,
          ethValueYen,
          xrpValueYen,
          xlmValueYen,
          cashAllocationPct: pct(cashYen),
          btcAllocationPct: pct(btcValueYen),
          ethAllocationPct: pct(ethValueYen),
          xrpAllocationPct: pct(xrpValueYen),
          xlmAllocationPct: pct(xlmValueYen),
          previousTotalYen,
          dayChangeYen: Math.round(totalYen - previousTotalYen),
          monthlyTargetYen: clampMonthlyTargetYen(assets.monthlyTargetYen ?? 0),
          monthlyRealizedPnlYen: monthlyPnl,
          targetProgressPct: Math.min(100, Math.round((monthlyPnl / monthlyTarget) * 100)),
          golemLevel: cashYen / 10_000,
          dragonLevel: btcValueYen / 10_000,
          phoenixLevel: ethValueYen / 10_000,
          seaDragonLevel: xrpValueYen / 10_000,
          silverShipLevel: xlmValueYen / 10_000,
          monthBuyYen,
          monthSellYen,
          monthTradeCount: monthTrades.length,
          monthRealizedPnlYen,
          byProduct,
          yesterday: summarizeDay(yesterdayKey, yesterdayTrades),
          today: summarizeDay(todayKey, todayTrades),
          todayHourly: buildHourlyBuckets(todayTrades, { fillAllHours: true }),
          yesterdayHourly: buildHourlyBuckets(yesterdayTrades, { fillAllHours: false }),
          trades: monthTrades
            .slice()
            .reverse()
            .slice(0, 40)
            .map(toTradeRow),
          tradeLedger: buildSolunaProductTradeLedger(allTrades),
          tradeLessons,
          tradeRules: [...SOLUNA_TRADE_RULES]
            .sort((a, b) => a.id - b.id)
            .map((r) => ({
            id: r.id,
            category: r.category,
            categoryLabel: categoryLabelJa(r.category),
            title: r.title,
            summary: r.summary,
          })),
          monthlySummaries: (assets.monthlySummaries ?? []).slice(-12).map((m) => ({
            month: m.month,
            openingBalanceYen: m.openingBalanceYen,
            targetProfitYen: clampMonthlyTargetYen(m.targetProfitYen),
            realizedPnlYen: m.realizedPnlYen,
            goalReached: m.goalReached,
          })),
          equityPerformance: buildEquityPerformance({
            principalYen: assets.principalYen ?? 100_000,
            totalYen,
            cashYen,
            monthlyTargetYen: clampMonthlyTargetYen(assets.monthlyTargetYen ?? 0),
            lastMonthTotalYen: assets.lastMonthTotalYen,
            monthlyRealizedPnlYen: monthlyPnl,
            monthlySummaries: (assets.monthlySummaries ?? []).map((m) => ({
              ...m,
              targetProfitYen: clampMonthlyTargetYen(m.targetProfitYen),
            })),
            equitySnapshots: assets.equitySnapshots ?? [],
            trades: allTrades,
          }),
          solComment: assets.solComment ?? "",
          lunaComment: assets.lunaComment ?? "",
        }
      : null,
    note,
    boinc: {
      monthRunCount: monthBoinc.length,
      monthPlannedMinutes: sumPlanned(monthBoinc),
      monthActualMinutes: sumActual(monthBoinc),
      monthCreditGranted: Math.round(sumCredit(monthBoinc) * 100) / 100,
      monthTasksCompleted: sumTasks(monthBoinc),
      lifetimePlannedMinutes: sumPlanned(boincRuns),
      lifetimeActualMinutes: sumActual(boincRuns),
      lifetimeCreditGranted: Math.round(sumCredit(boincRuns) * 100) / 100,
      lifetimeTasksCompleted: sumTasks(boincRuns),
      runs: boincRuns.slice(0, 45).map((r) => ({
        id: r.id,
        briefingId: r.briefingId,
        createdAt: r.createdAt,
        plannedMinutes: r.minutes,
        actualMinutes: r.result?.runMinutesActual ?? null,
        status: r.status,
        creditGranted: r.result?.creditGranted ?? null,
        tasksCompleted: r.result?.tasksCompleted ?? null,
        projectName: r.result?.projectName ?? null,
        projectUrl: r.result?.projectUrl ?? null,
        finishedAt: r.result?.finishedAt ?? null,
      })),
    },
    settlement: settlement
      ? {
          settlementName: settlement.settlementName,
          settlementLevel: settlement.settlementLevel,
          cumulativeMinutes: settlement.cumulativeMinutes,
          analysisSlots: settlement.analysisSlots,
          facilities: (settlement.facilities ?? []).map((f) => ({
            id: f.id,
            name: f.name,
            location: f.location,
            levelLabel: f.levelLabel,
            builtAt: f.builtAt,
          })),
          latestHeadline: settlement.latestEvent?.headline ?? null,
          latestTopic: settlement.latestEvent?.topic ?? null,
        }
      : null,
  };
}

function currentUtcMonth(): string {
  const now = new Date();
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
}

/**
 * コスト画面用: 新鮮なキャッシュのみ採用。古いスナップショットは台帳から再構築する。
 * （再発: allowStale で最大24h Note/BOINC が止まったまま見える）
 */
export async function getSolunaOpsAnalyticsReport(
  month: string,
): Promise<SolunaOpsAnalyticsReport> {
  const { readSolunaOpsCache, writeCosmosSolunaOpsCache } = await import(
    "@/lib/server/soluna-ops-cache"
  );

  const cached = await readSolunaOpsCache(month, false);
  if (
    cached?.assets?.equityPerformance?.points?.length &&
    cached.assets.tradeLedger
  ) {
    return cached;
  }

  const report = await buildSolunaOpsAnalyticsReport(month, {
    refreshLivePrices: false,
    includeLiveNoteStats: false,
  });
  await writeCosmosSolunaOpsCache(month, report);
  return report;
}

/**
 * Note / BOINC 直後用: 外部 API なしで台帳だけ反映してキャッシュを更新する。
 * asset-trade の warm（公開板・Note PV）より軽く、SWA 45s でも回しやすい。
 */
export async function refreshSolunaOpsAnalyticsFromLedger(
  month = currentUtcMonth(),
): Promise<SolunaOpsAnalyticsReport> {
  const { writeCosmosSolunaOpsCache } = await import("@/lib/server/soluna-ops-cache");
  const report = await buildSolunaOpsAnalyticsReport(month, {
    refreshLivePrices: false,
    includeLiveNoteStats: false,
  });
  await writeCosmosSolunaOpsCache(month, report);
  return report;
}

/** バッチ更新: 公開板・Note を含めて再構築してキャッシュする */
export async function warmSolunaOpsAnalyticsReport(
  month = currentUtcMonth(),
): Promise<SolunaOpsAnalyticsReport> {
  const { writeCosmosSolunaOpsCache } = await import("@/lib/server/soluna-ops-cache");
  const report = await buildSolunaOpsAnalyticsReport(month, {
    refreshLivePrices: true,
    includeLiveNoteStats: true,
  });
  await writeCosmosSolunaOpsCache(month, report);
  return report;
}

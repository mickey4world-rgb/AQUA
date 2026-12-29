/**
 * 日本株 Costs — 銘柄ごとの売買ラウンドトリップと実現損益。
 * スプレッドシート同型: 買/売の日付・単価・金額、利益、銘柄小計、総合計。
 */
import type { StockBrokerOrderRecord } from "@/lib/types/stock-broker-trade";

export type StockSymbolTradeRow = {
  kind: "closed" | "open";
  symbol: string;
  name: string;
  buyAt: string | null;
  buyPriceYen: number | null;
  buyAmountYen: number | null;
  sellAt: string | null;
  sellPriceYen: number | null;
  sellAmountYen: number | null;
  qty: number;
  pnlYen: number | null;
  /** 特定口座源泉徴収を差し引いた利益。損失時は pnlYen と同じ */
  pnlAfterTaxYen: number | null;
  dryRun: boolean;
};

export type StockSymbolTradeGroup = {
  symbol: string;
  name: string;
  rows: StockSymbolTradeRow[];
  buyAmountYen: number;
  sellAmountYen: number;
  pnlYen: number;
  pnlAfterTaxYen: number;
  closedCount: number;
  openCount: number;
};

export type StockSymbolTradeLedger = {
  groups: StockSymbolTradeGroup[];
  buyAmountYen: number;
  sellAmountYen: number;
  pnlYen: number;
  pnlAfterTaxYen: number;
  closedCount: number;
  openCount: number;
  dryRunOnly: boolean;
};

/** 上場株式の譲渡益税率（2014〜）。所得税等 15.315% + 住民税 5%。 */
export const STOCK_TOKUTEI_INCOME_TAX_RATE = 0.15315;
export const STOCK_TOKUTEI_RESIDENT_TAX_RATE = 0.05;

/**
 * 特定口座・源泉徴収ありの譲渡益税。所得税等と住民税をそれぞれ1円未満切り捨て。
 * 損失・ゼロ利益は 0。年内の損益通算による還付は見ない（行ごとの概算）。
 */
export function tokuteiWithholdingTaxYen(pnlYen: number): number {
  if (!(pnlYen > 0)) return 0;
  return (
    Math.floor(pnlYen * STOCK_TOKUTEI_INCOME_TAX_RATE) +
    Math.floor(pnlYen * STOCK_TOKUTEI_RESIDENT_TAX_RATE)
  );
}

export function pnlAfterTokuteiTaxYen(pnlYen: number): number {
  return pnlYen - tokuteiWithholdingTaxYen(pnlYen);
}

type Lot = {
  remainingQty: number;
  originalQty: number;
  priceYen: number;
  amountYen: number;
  createdAt: string;
  dryRun: boolean;
};

const SETTLEMENT_RE = /settlementYen=(\d+(?:\.\d+)?)/;
const STATEMENT_NAME_RE = /証券約定補完:\s*(.+?)\s+[売買]\s+@/;

function isFill(o: StockBrokerOrderRecord): boolean {
  if (o.symbol === "_CHECK_") return false;
  return o.status === "submitted" || o.status === "dry_run";
}

function jstTime(iso: string): number {
  const t = new Date(iso).getTime();
  return Number.isFinite(t) ? t : 0;
}

/** 約定日は Asia/Tokyo の暦日。UTC の slice は使わない。 */
export function formatJstTradeDate(iso: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "numeric",
    day: "numeric",
  }).formatToParts(new Date(iso));
  const year = parts.find((p) => p.type === "year")?.value ?? "";
  const month = Number(parts.find((p) => p.type === "month")?.value);
  const day = Number(parts.find((p) => p.type === "day")?.value);
  const nowYear = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
  }).format(new Date());
  const md = `${month}月${day}日`;
  return year && year !== nowYear ? `${year}年${md}` : md;
}

function amountYen(price: number, qty: number): number {
  return Math.round(price * qty);
}

export function parseSettlementYen(
  order: Pick<StockBrokerOrderRecord, "message" | "priceYen" | "qty">,
): number | null {
  const fromMsg = order.message?.match(SETTLEMENT_RE);
  if (fromMsg) {
    const n = Number(fromMsg[1]);
    if (Number.isFinite(n) && n > 0) return Math.round(n);
  }
  if (typeof order.priceYen === "number" && order.priceYen > 0 && order.qty > 0) {
    return amountYen(order.priceYen, order.qty);
  }
  return null;
}

function sliceAmount(totalYen: number, take: number, whole: number): number {
  if (!(whole > 0)) return 0;
  return Math.round((totalYen * take) / whole);
}

function pnlForSlice(input: {
  buyAmountYen: number;
  sellAmountYen: number;
  qty: number;
  sellQty: number;
  sellRealizedPnlYen?: number;
}): number {
  if (
    typeof input.sellRealizedPnlYen === "number" &&
    Number.isFinite(input.sellRealizedPnlYen) &&
    input.sellQty > 0
  ) {
    return Math.round((input.sellRealizedPnlYen * input.qty) / input.sellQty);
  }
  return input.sellAmountYen - input.buyAmountYen;
}

export function buildStockSymbolTradeLedger(
  orders: StockBrokerOrderRecord[],
  nameBySymbol: Map<string, string> = new Map(),
): StockSymbolTradeLedger {
  const fills = orders
    .filter(isFill)
    .sort((a, b) => jstTime(a.createdAt) - jstTime(b.createdAt));
  const hasLive = fills.some((o) => o.status === "submitted");
  const usable = hasLive ? fills.filter((o) => o.status === "submitted") : fills;
  const dryRunOnly = usable.length > 0 && usable.every((o) => o.status === "dry_run");

  const lotsBySymbol = new Map<string, Lot[]>();
  const rowsBySymbol = new Map<string, StockSymbolTradeRow[]>();

  const nameOf = (symbol: string): string => nameBySymbol.get(symbol) || symbol;

  const pushRow = (row: StockSymbolTradeRow) => {
    const list = rowsBySymbol.get(row.symbol) ?? [];
    list.push(row);
    rowsBySymbol.set(row.symbol, list);
  };

  for (const o of usable) {
    const price = typeof o.priceYen === "number" && o.priceYen > 0 ? o.priceYen : null;
    if (price == null || !(o.qty > 0)) continue;
    const dryRun = o.status === "dry_run" || o.dryRun;
    const name = nameOf(o.symbol);
    const orderAmount = parseSettlementYen(o) ?? amountYen(price, o.qty);

    if (o.side === "buy") {
      const lots = lotsBySymbol.get(o.symbol) ?? [];
      lots.push({
        remainingQty: o.qty,
        originalQty: o.qty,
        priceYen: price,
        amountYen: orderAmount,
        createdAt: o.createdAt,
        dryRun,
      });
      lotsBySymbol.set(o.symbol, lots);
      continue;
    }

    if (o.side !== "sell") continue;
    const lots = lotsBySymbol.get(o.symbol) ?? [];
    let remain = o.qty;
    while (remain > 0 && lots.length > 0) {
      const lot = lots[0]!;
      const take = Math.min(remain, lot.remainingQty);
      const buyAmountYen = sliceAmount(lot.amountYen, take, lot.originalQty);
      const sellAmountYen = sliceAmount(orderAmount, take, o.qty);
      pushRow({
        kind: "closed",
        symbol: o.symbol,
        name,
        buyAt: lot.createdAt,
        buyPriceYen: lot.priceYen,
        buyAmountYen,
        sellAt: o.createdAt,
        sellPriceYen: price,
        sellAmountYen,
        qty: take,
        pnlYen: pnlForSlice({
          buyAmountYen,
          sellAmountYen,
          qty: take,
          sellQty: o.qty,
          sellRealizedPnlYen: o.realizedPnlYen,
        }),
        pnlAfterTaxYen: null,
        dryRun: dryRun || lot.dryRun,
      });
      lot.remainingQty -= take;
      remain -= take;
      if (lot.remainingQty <= 0) lots.shift();
    }
    lotsBySymbol.set(o.symbol, lots);

    if (remain > 0) {
      const cost =
        typeof o.costPriceYen === "number" && o.costPriceYen > 0
          ? o.costPriceYen
          : null;
      const sellAmountYen = sliceAmount(orderAmount, remain, o.qty);
      const buyAmountYen = cost != null ? amountYen(cost, remain) : null;
      pushRow({
        kind: "closed",
        symbol: o.symbol,
        name,
        buyAt: null,
        buyPriceYen: cost,
        buyAmountYen,
        sellAt: o.createdAt,
        sellPriceYen: price,
        sellAmountYen,
        qty: remain,
        pnlYen:
          typeof o.realizedPnlYen === "number"
            ? Math.round((o.realizedPnlYen * remain) / o.qty)
            : buyAmountYen != null
              ? sellAmountYen - buyAmountYen
              : null,
        pnlAfterTaxYen: null,
        dryRun,
      });
    }
  }

  for (const [symbol, lots] of lotsBySymbol) {
    const name = nameOf(symbol);
    for (const lot of lots) {
      if (lot.remainingQty <= 0) continue;
      pushRow({
        kind: "open",
        symbol,
        name,
        buyAt: lot.createdAt,
        buyPriceYen: lot.priceYen,
        buyAmountYen: sliceAmount(lot.amountYen, lot.remainingQty, lot.originalQty),
        sellAt: null,
        sellPriceYen: null,
        sellAmountYen: null,
        qty: lot.remainingQty,
        pnlYen: null,
        pnlAfterTaxYen: null,
        dryRun: lot.dryRun,
      });
    }
  }

  for (const rows of rowsBySymbol.values()) {
    for (const row of rows) {
      row.pnlAfterTaxYen =
        row.pnlYen == null ? null : pnlAfterTokuteiTaxYen(row.pnlYen);
    }
  }

  const groups: StockSymbolTradeGroup[] = [...rowsBySymbol.entries()]
    .map(([symbol, rows]) => {
      const closed = rows.filter((r) => r.kind === "closed");
      const open = rows.filter((r) => r.kind === "open");
      return {
        symbol,
        name: rows[0]?.name || nameOf(symbol),
        rows: [...closed, ...open],
        buyAmountYen: rows.reduce((s, r) => s + (r.buyAmountYen ?? 0), 0),
        sellAmountYen: closed.reduce((s, r) => s + (r.sellAmountYen ?? 0), 0),
        pnlYen: closed.reduce((s, r) => s + (r.pnlYen ?? 0), 0),
        pnlAfterTaxYen: closed.reduce((s, r) => s + (r.pnlAfterTaxYen ?? 0), 0),
        closedCount: closed.length,
        openCount: open.length,
      };
    })
    .sort((a, b) => a.symbol.localeCompare(b.symbol, "ja"));

  return {
    groups,
    buyAmountYen: groups.reduce((s, g) => s + g.buyAmountYen, 0),
    sellAmountYen: groups.reduce((s, g) => s + g.sellAmountYen, 0),
    pnlYen: groups.reduce((s, g) => s + g.pnlYen, 0),
    pnlAfterTaxYen: groups.reduce((s, g) => s + g.pnlAfterTaxYen, 0),
    closedCount: groups.reduce((s, g) => s + g.closedCount, 0),
    openCount: groups.reduce((s, g) => s + g.openCount, 0),
    dryRunOnly,
  };
}

function putName(map: Map<string, string>, raw: string, name?: string) {
  const code = raw.replace(/\.T$/i, "").trim();
  const n = (name ?? "").trim();
  if (!code || !n || n === code) return;
  if (!map.has(code)) map.set(code, n);
}

export function resolveStockSymbolNames(input: {
  holdings?: Array<{ symbol: string; symbolName?: string }>;
  watches?: Array<{ ticker: string; name?: string; market?: string }>;
  statementFills?: Array<{ symbol: string; symbolName?: string }>;
  universeName?: (code: string) => string | undefined;
  orders?: StockBrokerOrderRecord[];
}): Map<string, string> {
  const map = new Map<string, string>();
  for (const f of input.statementFills ?? []) putName(map, f.symbol, f.symbolName);
  for (const h of input.holdings ?? []) putName(map, h.symbol, h.symbolName);
  for (const w of input.watches ?? []) {
    if ((w.market ?? "us") !== "jp") continue;
    putName(map, w.ticker, w.name);
  }
  for (const o of input.orders ?? []) {
    const m = o.reason?.match(STATEMENT_NAME_RE);
    if (m?.[1]) putName(map, o.symbol, m[1]);
  }
  if (input.universeName) {
    for (const o of input.orders ?? []) {
      putName(map, o.symbol, input.universeName(o.symbol));
    }
    for (const h of input.holdings ?? []) {
      putName(map, h.symbol, input.universeName(h.symbol));
    }
  }
  return map;
}

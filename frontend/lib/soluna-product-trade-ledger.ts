/**
 * 仮想通貨 Costs — 銘柄ごとの売買ラウンドトリップと実現損益。
 * 日本株一覧と同型: 買/売の日付・単価・金額、利益、銘柄小計、総合計。
 */
import { formatJstTradeDate } from "@/lib/stock-symbol-trade-ledger";
import type { SolunaTradeRecord } from "@/lib/types/soluna";

export { formatJstTradeDate };

export type SolunaProductTradeRow = {
  kind: "closed" | "open";
  product: string;
  name: string;
  buyAt: string | null;
  buyPriceYen: number | null;
  buyAmountYen: number | null;
  sellAt: string | null;
  sellPriceYen: number | null;
  sellAmountYen: number | null;
  qty: number;
  pnlYen: number | null;
};

export type SolunaProductTradeGroup = {
  product: string;
  name: string;
  rows: SolunaProductTradeRow[];
  buyAmountYen: number;
  sellAmountYen: number;
  pnlYen: number;
  closedCount: number;
  openCount: number;
};

export type SolunaProductTradeLedger = {
  groups: SolunaProductTradeGroup[];
  buyAmountYen: number;
  sellAmountYen: number;
  pnlYen: number;
  closedCount: number;
  openCount: number;
};

type Lot = {
  remainingQty: number;
  originalQty: number;
  priceYen: number;
  amountYen: number;
  createdAt: string;
};

const PRODUCT_ORDER = ["BTC_JPY", "ETH_JPY", "XRP_JPY", "XLM_JPY", "ZPG_JPY"];

const PRODUCT_NAMES: Record<string, string> = {
  BTC_JPY: "ビットコイン",
  ETH_JPY: "イーサリアム",
  XRP_JPY: "XRP",
  XLM_JPY: "ステラルーメン",
  ZPG_JPY: "ZPG",
};

const QTY_EPS = 1e-12;

export function solunaProductCode(product: string): string {
  return product.replace(/_JPY$/i, "");
}

export function solunaProductName(product: string): string {
  return PRODUCT_NAMES[product] ?? solunaProductCode(product);
}

export function formatSolunaUnitPrice(product: string, price: number): string {
  const code = solunaProductCode(product);
  if (code === "XRP" || code === "XLM") {
    return `${price.toLocaleString("ja-JP", { maximumFractionDigits: 2 })}円`;
  }
  return `${Math.round(price).toLocaleString("ja-JP")}円`;
}

function jstTime(iso: string): number {
  const t = new Date(iso).getTime();
  return Number.isFinite(t) ? t : 0;
}

function qtyOf(trade: SolunaTradeRecord): number {
  if (!(trade.priceBtc > 0) || !(trade.sizeJpy > 0)) return 0;
  return trade.sizeJpy / trade.priceBtc;
}

function sliceAmount(totalYen: number, take: number, whole: number): number {
  if (!(whole > 0)) return 0;
  return Math.round((totalYen * take) / whole);
}

function productSort(a: string, b: string): number {
  const ia = PRODUCT_ORDER.indexOf(a);
  const ib = PRODUCT_ORDER.indexOf(b);
  if (ia === -1 && ib === -1) return a.localeCompare(b, "ja");
  if (ia === -1) return 1;
  if (ib === -1) return -1;
  return ia - ib;
}

export function buildSolunaProductTradeLedger(
  trades: SolunaTradeRecord[],
): SolunaProductTradeLedger {
  const fills = [...trades].sort((a, b) => jstTime(a.createdAt) - jstTime(b.createdAt));
  const lotsByProduct = new Map<string, Lot[]>();
  const rowsByProduct = new Map<string, SolunaProductTradeRow[]>();

  const pushRow = (row: SolunaProductTradeRow) => {
    const list = rowsByProduct.get(row.product) ?? [];
    list.push(row);
    rowsByProduct.set(row.product, list);
  };

  for (const trade of fills) {
    const product = trade.product ?? "BTC_JPY";
    const name = solunaProductName(product);
    const qty = qtyOf(trade);
    if (!(qty > QTY_EPS) || !(trade.priceBtc > 0) || !(trade.sizeJpy > 0)) continue;

    if (trade.side === "BUY") {
      const lots = lotsByProduct.get(product) ?? [];
      lots.push({
        remainingQty: qty,
        originalQty: qty,
        priceYen: trade.priceBtc,
        amountYen: Math.round(trade.sizeJpy),
        createdAt: trade.createdAt,
      });
      lotsByProduct.set(product, lots);
      continue;
    }

    if (trade.side !== "SELL") continue;
    const lots = lotsByProduct.get(product) ?? [];
    let remain = qty;
    while (remain > QTY_EPS && lots.length > 0) {
      const lot = lots[0]!;
      const take = Math.min(remain, lot.remainingQty);
      const buyAmountYen = sliceAmount(lot.amountYen, take, lot.originalQty);
      const sellAmountYen = sliceAmount(Math.round(trade.sizeJpy), take, qty);
      const pnlYen =
        typeof trade.realizedPnlJpy === "number" && Number.isFinite(trade.realizedPnlJpy)
          ? Math.round((trade.realizedPnlJpy * take) / qty)
          : sellAmountYen - buyAmountYen;
      pushRow({
        kind: "closed",
        product,
        name,
        buyAt: lot.createdAt,
        buyPriceYen: lot.priceYen,
        buyAmountYen,
        sellAt: trade.createdAt,
        sellPriceYen: trade.priceBtc,
        sellAmountYen,
        qty: take,
        pnlYen,
      });
      lot.remainingQty -= take;
      remain -= take;
      if (lot.remainingQty <= QTY_EPS) lots.shift();
    }
    lotsByProduct.set(product, lots);

    if (remain > QTY_EPS) {
      const sellAmountYen = sliceAmount(Math.round(trade.sizeJpy), remain, qty);
      pushRow({
        kind: "closed",
        product,
        name,
        buyAt: null,
        buyPriceYen: null,
        buyAmountYen: null,
        sellAt: trade.createdAt,
        sellPriceYen: trade.priceBtc,
        sellAmountYen,
        qty: remain,
        pnlYen:
          typeof trade.realizedPnlJpy === "number"
            ? Math.round((trade.realizedPnlJpy * remain) / qty)
            : null,
      });
    }
  }

  for (const [product, lots] of lotsByProduct) {
    const name = solunaProductName(product);
    for (const lot of lots) {
      if (lot.remainingQty <= QTY_EPS) continue;
      pushRow({
        kind: "open",
        product,
        name,
        buyAt: lot.createdAt,
        buyPriceYen: lot.priceYen,
        buyAmountYen: sliceAmount(lot.amountYen, lot.remainingQty, lot.originalQty),
        sellAt: null,
        sellPriceYen: null,
        sellAmountYen: null,
        qty: lot.remainingQty,
        pnlYen: null,
      });
    }
  }

  const groups: SolunaProductTradeGroup[] = [...rowsByProduct.entries()]
    .map(([product, rows]) => {
      const closed = rows.filter((r) => r.kind === "closed");
      const open = rows.filter((r) => r.kind === "open");
      return {
        product,
        name: rows[0]?.name || solunaProductName(product),
        rows: [...closed, ...open],
        buyAmountYen: rows.reduce((s, r) => s + (r.buyAmountYen ?? 0), 0),
        sellAmountYen: closed.reduce((s, r) => s + (r.sellAmountYen ?? 0), 0),
        pnlYen: closed.reduce((s, r) => s + (r.pnlYen ?? 0), 0),
        closedCount: closed.length,
        openCount: open.length,
      };
    })
    .sort((a, b) => productSort(a.product, b.product));

  return {
    groups,
    buyAmountYen: groups.reduce((s, g) => s + g.buyAmountYen, 0),
    sellAmountYen: groups.reduce((s, g) => s + g.sellAmountYen, 0),
    pnlYen: groups.reduce((s, g) => s + g.pnlYen, 0),
    closedCount: groups.reduce((s, g) => s + g.closedCount, 0),
    openCount: groups.reduce((s, g) => s + g.openCount, 0),
  };
}

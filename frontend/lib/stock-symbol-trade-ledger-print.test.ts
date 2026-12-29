// 完全架空・実在組織／人名禁止（銘柄コード・名称・金額はすべてテスト用）
import assert from "node:assert/strict";
import type { StockBrokerOrderRecord } from "./types/stock-broker-trade";
import { buildStockSymbolTradeLedger } from "./stock-symbol-trade-ledger";
import {
  buildStockLedgerPrintHtml,
  stockLedgerPdfFileName,
} from "./stock-symbol-trade-ledger-print";

function order(
  partial: Partial<StockBrokerOrderRecord> &
    Pick<
      StockBrokerOrderRecord,
      "id" | "side" | "symbol" | "qty" | "status" | "createdAt"
    >,
): StockBrokerOrderRecord {
  return {
    userId: "u1",
    intentId: `i-${partial.id}`,
    exchange: 27,
    dryRun: partial.status === "dry_run",
    reason: "",
    priceYen: 100,
    ...partial,
  };
}

const ledger = buildStockSymbolTradeLedger(
  [
    order({
      id: "b1",
      side: "buy",
      symbol: "9001",
      qty: 100,
      status: "submitted",
      createdAt: "2026-12-21T15:00:00.000Z",
      priceYen: 220,
    }),
    order({
      id: "s1",
      side: "sell",
      symbol: "9001",
      qty: 100,
      status: "submitted",
      createdAt: "2026-12-28T15:00:00.000Z",
      priceYen: 242,
      realizedPnlYen: 2200,
    }),
    order({
      id: "b2",
      side: "buy",
      symbol: "9002",
      qty: 100,
      status: "submitted",
      createdAt: "2026-12-25T00:00:00.000Z",
      priceYen: 2350,
    }),
  ],
  new Map([
    ["9001", "サンプル工業"],
    ["9002", "デモ電機"],
  ]),
);

const html = buildStockLedgerPrintHtml(ledger, "2026年12月30日 7:41");
assert.match(html, /日本株 銘柄別の売買と利益/);
assert.match(html, /9001 サンプル工業/);
assert.match(html, /9002 デモ電機/);
assert.match(html, /税引後/);
assert.match(html, /\+2,200円/);
assert.match(html, /\+1,754円/);
assert.match(html, /保有中/);
assert.match(html, /9001 合計/);
assert.match(html, /9002 合計/);
assert.match(html, /総合計/);
assert.match(html, /12月22日/);
assert.doesNotMatch(html, /12月21日/);
assert.match(
  stockLedgerPdfFileName(new Date("2026-12-29T16:00:00.000Z")),
  /日本株_銘柄別売買_20261230\.pdf/,
);

console.log("stock-symbol-trade-ledger-print.test.ts ok");

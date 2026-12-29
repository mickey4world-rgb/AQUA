// 完全架空・実在組織／人名禁止（金額・日時はテスト用）
import assert from "node:assert/strict";
import type { SolunaTradeRecord } from "./types/soluna";
import { buildSolunaProductTradeLedger } from "./soluna-product-trade-ledger";
import {
  buildSolunaLedgerPrintHtml,
  solunaLedgerPdfFileName,
} from "./soluna-product-trade-ledger-print";

function trade(
  partial: Partial<SolunaTradeRecord> &
    Pick<SolunaTradeRecord, "id" | "side" | "product" | "createdAt" | "sizeJpy" | "priceBtc">,
): SolunaTradeRecord {
  return {
    reason: "test",
    briefingId: "b1",
    ...partial,
  };
}

const ledger = buildSolunaProductTradeLedger([
  trade({
    id: "b1",
    side: "BUY",
    product: "BTC_JPY",
    createdAt: "2026-12-21T15:00:00.000Z",
    sizeJpy: 10000,
    priceBtc: 10_000_000,
  }),
  trade({
    id: "s1",
    side: "SELL",
    product: "BTC_JPY",
    createdAt: "2026-12-28T15:00:00.000Z",
    sizeJpy: 11000,
    priceBtc: 11_000_000,
    realizedPnlJpy: 1000,
  }),
  trade({
    id: "b2",
    side: "BUY",
    product: "ETH_JPY",
    createdAt: "2026-12-25T00:00:00.000Z",
    sizeJpy: 9000,
    priceBtc: 450_000,
  }),
]);

const html = buildSolunaLedgerPrintHtml(ledger, "2026年12月30日 7:54");
assert.match(html, /仮想通貨 銘柄別の売買と利益/);
assert.match(html, /BTC ビットコイン/);
assert.match(html, /ETH イーサリアム/);
assert.match(html, /\+1,000円/);
assert.match(html, /保有中/);
assert.match(html, /BTC 合計/);
assert.match(html, /ETH 合計/);
assert.match(html, /総合計/);
assert.match(html, /12月22日/);
assert.doesNotMatch(html, /税引後/);
assert.match(
  solunaLedgerPdfFileName(new Date("2026-12-29T16:00:00.000Z")),
  /仮想通貨_銘柄別売買_20261230\.pdf/,
);

console.log("soluna-product-trade-ledger-print.test.ts ok");

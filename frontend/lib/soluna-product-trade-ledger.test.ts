// 完全架空・実在組織／人名禁止（金額・日時はテスト用）
import assert from "node:assert/strict";
import type { SolunaTradeRecord } from "./types/soluna";
import {
  buildSolunaProductTradeLedger,
  formatJstTradeDate,
} from "./soluna-product-trade-ledger";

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
    createdAt: "2026-12-24T00:00:00.000Z",
    sizeJpy: 8000,
    priceBtc: 400_000,
  }),
  trade({
    id: "b3",
    side: "BUY",
    product: "ETH_JPY",
    createdAt: "2026-12-25T00:00:00.000Z",
    sizeJpy: 9000,
    priceBtc: 450_000,
  }),
  trade({
    id: "s2",
    side: "SELL",
    product: "ETH_JPY",
    createdAt: "2026-12-25T01:00:00.000Z",
    sizeJpy: 8200,
    priceBtc: 410_000,
    realizedPnlJpy: 200,
  }),
]);

assert.equal(ledger.groups.length, 2);
const btc = ledger.groups.find((g) => g.product === "BTC_JPY")!;
assert.equal(btc.name, "ビットコイン");
assert.equal(btc.rows.length, 1);
assert.equal(btc.rows[0]!.kind, "closed");
assert.equal(btc.rows[0]!.buyAmountYen, 10000);
assert.equal(btc.rows[0]!.sellAmountYen, 11000);
assert.equal(btc.rows[0]!.pnlYen, 1000);
assert.match(formatJstTradeDate(btc.rows[0]!.buyAt!), /12月22日/);
assert.doesNotMatch(formatJstTradeDate(btc.rows[0]!.buyAt!), /21/);

const eth = ledger.groups.find((g) => g.product === "ETH_JPY")!;
assert.equal(eth.closedCount, 1);
assert.equal(eth.openCount, 1);
assert.equal(eth.rows[0]!.pnlYen, 200);
assert.equal(eth.rows[1]!.kind, "open");
assert.equal(eth.rows[1]!.buyAmountYen, 9000);
assert.equal(eth.rows[1]!.pnlYen, null);
assert.equal(eth.pnlYen, 200);

assert.equal(ledger.pnlYen, 1200);
assert.equal(ledger.closedCount, 2);
assert.equal(ledger.openCount, 1);

const empty = buildSolunaProductTradeLedger([]);
assert.equal(empty.groups.length, 0);
assert.equal(empty.pnlYen, 0);

const stale = buildSolunaProductTradeLedger([
  trade({
    id: "b-stale",
    side: "BUY",
    product: "XRP_JPY",
    createdAt: "2030-02-03T00:15:00.000Z",
    sizeJpy: 63600,
    priceBtc: 636,
  }),
  trade({
    id: "s-stale",
    side: "SELL",
    product: "XRP_JPY",
    createdAt: "2030-02-21T00:15:00.000Z",
    sizeJpy: 59400,
    priceBtc: 594,
    realizedPnlJpy: 900,
  }),
]);
assert.equal(stale.groups[0]!.rows[0]!.pnlYen, -4200);

console.log("soluna-product-trade-ledger.test.ts ok");

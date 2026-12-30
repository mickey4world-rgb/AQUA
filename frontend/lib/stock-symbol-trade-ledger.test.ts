// 完全架空・実在組織／人名禁止（銘柄コード・名称・金額はすべてテスト用）
import assert from "node:assert/strict";
import type { StockBrokerOrderRecord } from "./types/stock-broker-trade";
import {
  buildStockSymbolTradeLedger,
  formatJstTradeDate,
  pnlAfterTokuteiTaxYen,
  resolveStockSymbolNames,
  tokuteiWithholdingTaxYen,
} from "./stock-symbol-trade-ledger";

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

const names = new Map([
  ["9001", "サンプル工業"],
  ["9002", "デモ電機"],
]);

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
      createdAt: "2026-12-24T00:00:00.000Z",
      priceYen: 2320,
      message: "settlementYen=231100; source=broker-statement",
    }),
    order({
      id: "b3",
      side: "buy",
      symbol: "9002",
      qty: 100,
      status: "submitted",
      createdAt: "2026-12-25T00:00:00.000Z",
      priceYen: 2350,
      message: "settlementYen=234950; source=broker-statement",
    }),
    order({
      id: "s2",
      side: "sell",
      symbol: "9002",
      qty: 100,
      status: "submitted",
      createdAt: "2026-12-25T01:00:00.000Z",
      priceYen: 2324,
      realizedPnlYen: 1250,
      message: "settlementYen=232350; source=broker-statement",
    }),
  ],
  names,
);

assert.equal(ledger.groups.length, 2);
const g1 = ledger.groups.find((g) => g.symbol === "9001")!;
assert.equal(g1.name, "サンプル工業");
assert.equal(g1.rows.length, 1);
assert.equal(g1.rows[0]!.kind, "closed");
assert.equal(g1.rows[0]!.buyPriceYen, 220);
assert.equal(g1.rows[0]!.sellPriceYen, 242);
assert.equal(g1.rows[0]!.buyAmountYen, 22000);
assert.equal(g1.rows[0]!.sellAmountYen, 24200);
assert.equal(g1.rows[0]!.pnlYen, 2200);
assert.equal(tokuteiWithholdingTaxYen(2200), 446);
assert.equal(g1.rows[0]!.pnlAfterTaxYen, 1754);
assert.equal(g1.pnlYen, 2200);
assert.equal(g1.pnlAfterTaxYen, 1754);
assert.match(formatJstTradeDate(g1.rows[0]!.buyAt!), /12月22日/);
assert.doesNotMatch(formatJstTradeDate(g1.rows[0]!.buyAt!), /21/);

const g2 = ledger.groups.find((g) => g.symbol === "9002")!;
assert.equal(g2.closedCount, 1);
assert.equal(g2.openCount, 1);
assert.equal(g2.rows[0]!.buyPriceYen, 2320);
assert.equal(g2.rows[0]!.sellPriceYen, 2324);
assert.equal(g2.rows[0]!.buyAmountYen, 231100);
assert.equal(g2.rows[0]!.sellAmountYen, 232350);
assert.equal(g2.rows[0]!.pnlYen, 1250);
assert.equal(tokuteiWithholdingTaxYen(1250), 253);
assert.equal(g2.rows[0]!.pnlAfterTaxYen, 997);
assert.equal(g2.rows[1]!.kind, "open");
assert.equal(g2.rows[1]!.buyPriceYen, 2350);
assert.equal(g2.rows[1]!.buyAmountYen, 234950);
assert.equal(g2.rows[1]!.pnlYen, null);
assert.equal(g2.rows[1]!.pnlAfterTaxYen, null);
assert.equal(g2.pnlYen, 1250);
assert.equal(g2.pnlAfterTaxYen, 997);

assert.equal(ledger.pnlYen, 3450);
assert.equal(ledger.pnlAfterTaxYen, 2751);
assert.equal(ledger.closedCount, 2);
assert.equal(ledger.openCount, 1);

assert.equal(tokuteiWithholdingTaxYen(0), 0);
assert.equal(tokuteiWithholdingTaxYen(-180), 0);
assert.equal(pnlAfterTokuteiTaxYen(-180), -180);
assert.equal(tokuteiWithholdingTaxYen(100_000), 20_315);

const empty = buildStockSymbolTradeLedger([]);
assert.equal(empty.groups.length, 0);
assert.equal(empty.pnlYen, 0);
assert.equal(empty.pnlAfterTaxYen, 0);

const resolved = resolveStockSymbolNames({
  statementFills: [{ symbol: "9001", symbolName: "サンプル工業" }],
  holdings: [{ symbol: "9002", symbolName: "デモ電機" }],
  universeName: (code) => (code === "9001" ? "別名" : undefined),
});
assert.equal(resolved.get("9001"), "サンプル工業");
assert.equal(resolved.get("9002"), "デモ電機");

const dryOnly = buildStockSymbolTradeLedger([
  order({
    id: "d1",
    side: "buy",
    symbol: "9003",
    qty: 100,
    status: "dry_run",
    createdAt: "2026-12-20T00:00:00.000Z",
    priceYen: 100,
  }),
]);
assert.equal(dryOnly.dryRunOnly, true);
assert.equal(dryOnly.openCount, 1);
assert.equal(dryOnly.groups[0]!.rows[0]!.pnlAfterTaxYen, null);

const lossLedger = buildStockSymbolTradeLedger(
  [
    order({
      id: "lb",
      side: "buy",
      symbol: "9004",
      qty: 100,
      status: "submitted",
      createdAt: "2030-01-07T00:15:00.000Z",
      priceYen: 1000,
      message: "settlementYen=100150",
    }),
    order({
      id: "ls",
      side: "sell",
      symbol: "9004",
      qty: 100,
      status: "submitted",
      createdAt: "2030-01-07T00:20:00.000Z",
      priceYen: 1000,
      realizedPnlYen: -180,
      message: "settlementYen=99970",
    }),
  ],
  new Map([["9004", "テスト物産"]]),
);
assert.equal(lossLedger.groups[0]!.rows[0]!.pnlYen, -180);
assert.equal(lossLedger.groups[0]!.rows[0]!.pnlAfterTaxYen, -180);

const stalePnlLedger = buildStockSymbolTradeLedger(
  [
    order({
      id: "sb",
      side: "buy",
      symbol: "9005",
      qty: 100,
      status: "submitted",
      createdAt: "2030-02-03T00:15:00.000Z",
      priceYen: 254,
    }),
    order({
      id: "ss",
      side: "sell",
      symbol: "9005",
      qty: 100,
      status: "submitted",
      createdAt: "2030-02-20T00:15:00.000Z",
      priceYen: 242,
      realizedPnlYen: 400,
    }),
    order({
      id: "sb2",
      side: "buy",
      symbol: "9006",
      qty: 100,
      status: "submitted",
      createdAt: "2030-02-04T00:15:00.000Z",
      priceYen: 636,
    }),
    order({
      id: "ss2",
      side: "sell",
      symbol: "9006",
      qty: 100,
      status: "submitted",
      createdAt: "2030-02-21T00:15:00.000Z",
      priceYen: 594,
      realizedPnlYen: 900,
    }),
  ],
  new Map([
    ["9005", "サンプル通信"],
    ["9006", "デモ商店"],
  ]),
);
assert.equal(stalePnlLedger.groups.find((g) => g.symbol === "9005")!.rows[0]!.pnlYen, -1200);
assert.equal(stalePnlLedger.groups.find((g) => g.symbol === "9006")!.rows[0]!.pnlYen, -4200);
assert.ok(
  stalePnlLedger.groups.every((g) =>
    g.rows
      .filter((r) => r.kind === "closed")
      .every((r) => r.pnlYen === (r.sellAmountYen ?? 0) - (r.buyAmountYen ?? 0)),
  ),
);

console.log("stock-symbol-trade-ledger.test.ts ok");

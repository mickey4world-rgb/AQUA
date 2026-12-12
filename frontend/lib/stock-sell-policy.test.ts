/**
 * Run from frontend/: npx --yes tsx --tsconfig tsconfig.json lib/stock-sell-policy.test.ts
 * (path aliases may need the app runner; logic is pure)
 */
import assert from "node:assert/strict";
import {
  decideStockSellIntent,
  earliestStockBuyAtMs,
  latestStockBuy,
  STOCK_STOP_LOSS_MIN_HOLD_MS,
} from "./stock-sell-policy";
import type { StockBrokerOrderRecord } from "./types/stock-broker-trade";

function buyOrder(
  symbol: string,
  createdAt: string,
  priceYen = 1000,
): StockBrokerOrderRecord {
  return {
    id: `b-${symbol}-${createdAt}`,
    userId: "u",
    intentId: "i",
    side: "buy",
    symbol,
    exchange: 27,
    qty: 100,
    status: "submitted",
    dryRun: false,
    reason: "t",
    priceYen,
    createdAt,
  };
}

const now = Date.parse("2026-10-20T06:00:00.000Z");

{
  // 10分前に買った銘柄を赤字で売らない
  const boughtAt = new Date(now - 10 * 60_000).toISOString();
  const orders = [buyOrder("7203", boughtAt)];
  assert.equal(earliestStockBuyAtMs(orders, "7203"), Date.parse(boughtAt));
  const d = decideStockSellIntent({
    symbol: "7203",
    buyPrice: 1000,
    currentPrice: 900,
    adviceAction: "sell",
    targetPrice: 1200,
    preferEarlierTakeProfit: true,
    orders,
    nowMs: now,
  });
  assert.equal(d, null, "underwater + fresh hold must not sell");
}

{
  // プラス圏のAI売りは可
  const boughtAt = new Date(now - 10 * 60_000).toISOString();
  const d = decideStockSellIntent({
    symbol: "7203",
    buyPrice: 1000,
    currentPrice: 1050,
    adviceAction: "sell",
    targetPrice: 1200,
    preferEarlierTakeProfit: false,
    orders: [buyOrder("7203", boughtAt)],
    nowMs: now,
  });
  assert.ok(d);
  assert.equal(d!.kind, "take-profit");
}

{
  // 微プラス（手数料負け級）は売らない
  const boughtAt = new Date(now - 10 * 60_000).toISOString();
  const d = decideStockSellIntent({
    symbol: "7203",
    buyPrice: 1000,
    currentPrice: 1002,
    adviceAction: "sell",
    targetPrice: 1200,
    preferEarlierTakeProfit: false,
    orders: [buyOrder("7203", boughtAt)],
    nowMs: now,
  });
  assert.equal(d, null, "sub-0.5% green must not take-profit");
}

{
  // 1年超・深い含み損でも、今は損切オフ（余剰・利益なし局面）
  const boughtAt = new Date(now - STOCK_STOP_LOSS_MIN_HOLD_MS - 86_400_000).toISOString();
  const d = decideStockSellIntent({
    symbol: "7203",
    buyPrice: 1000,
    currentPrice: 700,
    adviceAction: "hold",
    targetPrice: 1200,
    preferEarlierTakeProfit: false,
    orders: [buyOrder("7203", boughtAt)],
    nowMs: now,
  });
  assert.equal(d, null, "STOCK_ALLOW_STOP_LOSS=false → no stop-loss even after 1y");
}

{
  // −3%・直近買い: 絶対に売らない（再発オラクル）
  const boughtAt = new Date(now - 10 * 60_000).toISOString();
  const d = decideStockSellIntent({
    symbol: "6758",
    buyPrice: 1000,
    currentPrice: 970,
    adviceAction: "sell",
    targetPrice: 900,
    preferEarlierTakeProfit: true,
    orders: [buyOrder("6758", boughtAt)],
    nowMs: now,
  });
  assert.equal(d, null, "bought 10m ago at -3% must NOT sell");
}

{
  // 保有不明＝1年未満扱い → 損切りしない
  const d = decideStockSellIntent({
    symbol: "9999",
    buyPrice: 1000,
    currentPrice: 700,
    adviceAction: "sell",
    targetPrice: 0,
    preferEarlierTakeProfit: false,
    orders: [],
    nowMs: now,
  });
  assert.equal(d, null);
}

{
  // 4689型: 平均取得520で+でも、直近買527より安い524は利確しない
  const boughtAt = new Date(now - 24 * 60 * 60_000).toISOString();
  const orders = [buyOrder("4689", boughtAt, 527)];
  assert.equal(latestStockBuy(orders, "4689")?.priceYen, 527);
  const blocked = decideStockSellIntent({
    symbol: "4689",
    buyPrice: 520,
    currentPrice: 524,
    adviceAction: "hold",
    targetPrice: 0,
    preferEarlierTakeProfit: false,
    orders,
    nowMs: now,
    monthlyHarvest: { needed: true, urgent: true, isCandidate: true },
  });
  assert.equal(blocked, null, "avg green but below recent buy must NOT take-profit");

  const ok = decideStockSellIntent({
    symbol: "4689",
    buyPrice: 520,
    currentPrice: 535,
    adviceAction: "hold",
    targetPrice: 0,
    preferEarlierTakeProfit: false,
    orders,
    nowMs: now,
    monthlyHarvest: { needed: true, urgent: true, isCandidate: true },
  });
  assert.ok(ok);
  assert.equal(ok!.kind, "take-profit");
}

console.log("stock-sell-policy.test.ts: ok");

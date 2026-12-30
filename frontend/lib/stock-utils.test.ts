import assert from "node:assert/strict";
import { STOCK_JP_UNIVERSE, stockJpUniverseByCode } from "./stock-jp-universe";
import { displayTicker, normalizeTicker, parseJpStockCode } from "./stock-utils";

assert.equal(parseJpStockCode("7203"), "7203");
assert.equal(parseJpStockCode("7203.T"), "7203");
assert.equal(parseJpStockCode("247A"), "247A");
assert.equal(parseJpStockCode("247a.t"), "247A");
assert.equal(parseJpStockCode("TSE:247A"), "247A");
assert.equal(parseJpStockCode("AAPL"), null);
assert.equal(parseJpStockCode("24A1"), null);

assert.equal(normalizeTicker("7203", "jp"), "7203.T");
assert.equal(normalizeTicker("247A", "jp"), "247A.T");
assert.equal(normalizeTicker("247a.t", "jp"), "247A.T");
assert.equal(normalizeTicker("AAPL", "jp"), "AAPL");
assert.equal(normalizeTicker("tsla", "us"), "TSLA");

assert.equal(displayTicker("247A.T", "jp"), "247A");
assert.equal(displayTicker("247a.t", "jp"), "247A");
assert.equal(displayTicker("7203.T", "jp"), "7203");

const codes = STOCK_JP_UNIVERSE.map((e) => e.code);
assert.ok(codes.includes("9501"));
assert.ok(codes.includes("3858"));
assert.ok(codes.includes("247A"));
assert.equal(stockJpUniverseByCode("247A.T")?.name, "AIロボティクス");
assert.equal(stockJpUniverseByCode("9501")?.name, "東京電力HD");
assert.equal(stockJpUniverseByCode("3858")?.name, "ユビキタスAI");

console.log("stock-utils.test.ts: ok");

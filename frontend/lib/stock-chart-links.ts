/**
 * 外部チャート（ローソク足）リンク。埋め込みより安定・規約安全。
 * 日本株は東証コード（数字4桁、または数字3桁＋英字1桁）。
 */
import { parseJpStockCode } from "./stock-utils";

export type StockChartLink = {
  id: "kabutan" | "tradingview" | "yahoo-jp";
  label: string;
  href: string;
};

/** 7203 / 247A / 7203.T / TSE:247A → 東証コード */
export function jpStockCode4(raw: string): string | null {
  return parseJpStockCode(raw);
}

export function stockChartLinksForCode(codeOrTicker: string): StockChartLink[] {
  const code = jpStockCode4(codeOrTicker);
  if (!code) return [];
  return [
    {
      id: "kabutan",
      label: "株探",
      href: `https://kabutan.jp/stock/chart?code=${encodeURIComponent(code)}`,
    },
    {
      id: "tradingview",
      label: "TV",
      href: `https://www.tradingview.com/chart/?symbol=${encodeURIComponent(`TSE:${code}`)}`,
    },
    {
      id: "yahoo-jp",
      label: "Y!ファイナンス",
      href: `https://finance.yahoo.co.jp/quote/${encodeURIComponent(`${code}.T`)}/chart`,
    },
  ];
}

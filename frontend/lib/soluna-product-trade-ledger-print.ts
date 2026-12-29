/**
 * 仮想通貨 Costs — 銘柄別売買一覧の印刷用HTML。
 */
import type {
  SolunaProductTradeGroup,
  SolunaProductTradeLedger,
  SolunaProductTradeRow,
} from "@/lib/soluna-product-trade-ledger";
import {
  formatJstTradeDate,
  formatSolunaUnitPrice,
  solunaProductCode,
} from "@/lib/soluna-product-trade-ledger";
import { formatJstPrintedAt } from "@/lib/stock-symbol-trade-ledger-print";

export const SOLUNA_LEDGER_PRINT_WIDTH_PX = 1120;
export const SOLUNA_LEDGER_PRINT_HEIGHT_PX = 792;

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function formatYen(n: number): string {
  return `${Math.round(n).toLocaleString("ja-JP")}円`;
}

function formatPnl(n: number): string {
  const sign = n > 0 ? "+" : n < 0 ? "−" : "";
  return `${sign}${Math.abs(Math.round(n)).toLocaleString("ja-JP")}円`;
}

function formatAmount(n: number | null): string {
  return n == null ? "—" : Math.round(n).toLocaleString("ja-JP");
}

function symbolLabel(product: string, name: string): string {
  const code = solunaProductCode(product);
  return name && name !== code ? `${code} ${name}` : code;
}

export function solunaLedgerPdfFileName(now: Date = new Date()): string {
  const ymd = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  return `仮想通貨_銘柄別売買_${ymd.replaceAll("-", "")}.pdf`;
}

const TABLE_HEAD = `
  <thead>
    <tr>
      <th>銘柄</th>
      <th>買日付</th>
      <th>買</th>
      <th>買単価</th>
      <th>買金額</th>
      <th>売日付</th>
      <th>売</th>
      <th>売単価</th>
      <th>売金額</th>
      <th>利益</th>
    </tr>
  </thead>
`;

function tradeRowHtml(row: SolunaProductTradeRow): string {
  const buySide = row.buyAt || row.buyPriceYen != null ? "買" : "—";
  const sellDate = row.sellAt ? formatJstTradeDate(row.sellAt) : "保有中";
  const sellSide = row.kind === "closed" ? "売" : "—";
  return `<tr>
    <td>${escapeHtml(symbolLabel(row.product, row.name))}</td>
    <td>${row.buyAt ? escapeHtml(formatJstTradeDate(row.buyAt)) : "—"}</td>
    <td>${buySide}</td>
    <td>${row.buyPriceYen != null ? escapeHtml(formatSolunaUnitPrice(row.product, row.buyPriceYen)) : "—"}</td>
    <td>${escapeHtml(formatAmount(row.buyAmountYen))}</td>
    <td>${escapeHtml(sellDate)}</td>
    <td>${sellSide}</td>
    <td>${row.sellPriceYen != null ? escapeHtml(formatSolunaUnitPrice(row.product, row.sellPriceYen)) : "—"}</td>
    <td>${escapeHtml(formatAmount(row.sellAmountYen))}</td>
    <td>${row.pnlYen != null ? escapeHtml(formatPnl(row.pnlYen)) : "—"}</td>
  </tr>`;
}

function groupTotalHtml(group: SolunaProductTradeGroup): string {
  return `<tr class="total">
    <td>${escapeHtml(solunaProductCode(group.product))} 合計</td>
    <td colspan="3"></td>
    <td>${escapeHtml(group.buyAmountYen.toLocaleString("ja-JP"))}</td>
    <td colspan="3"></td>
    <td>${group.sellAmountYen > 0 ? escapeHtml(group.sellAmountYen.toLocaleString("ja-JP")) : "—"}</td>
    <td>${group.closedCount > 0 ? escapeHtml(formatPnl(group.pnlYen)) : "—"}</td>
  </tr>`;
}

function grandTotalHtml(ledger: SolunaProductTradeLedger): string {
  return `<tr class="grand">
    <td colspan="4">総合計</td>
    <td>${escapeHtml(formatYen(ledger.buyAmountYen))}</td>
    <td colspan="3"></td>
    <td>${escapeHtml(formatYen(ledger.sellAmountYen))}</td>
    <td>${escapeHtml(formatPnl(ledger.pnlYen))}</td>
  </tr>`;
}

export function solunaLedgerPrintCaption(): string {
  return "これまでの約定を銘柄ごとに買いと売りで突き合わせ、実現した利益を出します。未売却の買いは「保有中」です。金額は台帳の約定金額です。";
}

export function buildSolunaLedgerPrintBodyRows(
  ledger: SolunaProductTradeLedger,
): string[] {
  const rows: string[] = [];
  for (const group of ledger.groups) {
    for (const row of group.rows) rows.push(tradeRowHtml(row));
    rows.push(groupTotalHtml(group));
  }
  rows.push(grandTotalHtml(ledger));
  return rows;
}

const PAGE_STYLE = `
  box-sizing:border-box;
  width:${SOLUNA_LEDGER_PRINT_WIDTH_PX}px;
  min-height:${SOLUNA_LEDGER_PRINT_HEIGHT_PX}px;
  padding:28px 32px 24px;
  background:#ffffff;
  color:#111827;
  font-family:"Yu Gothic","Hiragino Sans","Meiryo","Noto Sans JP",sans-serif;
`;

const TABLE_STYLE = `
  width:100%;
  border-collapse:collapse;
  font-size:11px;
  line-height:1.35;
`;

export function buildSolunaLedgerPrintPageHtml(input: {
  ledger: SolunaProductTradeLedger;
  bodyRows: string[];
  pageIndex: number;
  pageCount: number;
  printedAt: string;
}): string {
  const title =
    input.pageIndex === 0
      ? `<h1 style="margin:0 0 6px;font-size:20px;">仮想通貨 銘柄別の売買と利益</h1>
         <p style="margin:0 0 8px;font-size:11px;color:#4b5563;">出力 ${escapeHtml(input.printedAt)}（日本時間）</p>
         <p style="margin:0 0 14px;font-size:11px;color:#4b5563;">${escapeHtml(solunaLedgerPrintCaption())}</p>`
      : `<p style="margin:0 0 10px;font-size:12px;color:#4b5563;">仮想通貨 銘柄別の売買と利益（続き）</p>`;
  return `<section data-ledger-print-page="${input.pageIndex}" style="${PAGE_STYLE}">
    ${title}
    <table style="${TABLE_STYLE}">
      ${TABLE_HEAD}
      <tbody>
        ${input.bodyRows.join("")}
      </tbody>
    </table>
    <p style="margin:12px 0 0;font-size:10px;color:#6b7280;text-align:right;">${input.pageIndex + 1} / ${input.pageCount}</p>
    <style>
      [data-ledger-print-page] th, [data-ledger-print-page] td {
        border:1px solid #d1d5db;
        padding:5px 6px;
        text-align:left;
        white-space:nowrap;
        vertical-align:top;
      }
      [data-ledger-print-page] th { background:#f3f4f6; font-weight:600; }
      [data-ledger-print-page] tr.total td { background:#f9fafb; font-weight:700; }
      [data-ledger-print-page] tr.grand td { background:#fff7ed; font-weight:700; }
    </style>
  </section>`;
}

export function buildSolunaLedgerPrintHtml(
  ledger: SolunaProductTradeLedger,
  printedAt: string = formatJstPrintedAt(),
): string {
  return buildSolunaLedgerPrintPageHtml({
    ledger,
    bodyRows: buildSolunaLedgerPrintBodyRows(ledger),
    pageIndex: 0,
    pageCount: 1,
    printedAt,
  });
}

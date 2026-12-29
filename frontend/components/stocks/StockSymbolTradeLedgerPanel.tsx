"use client";

import { useState } from "react";
import type { StockSymbolTradeLedger } from "@/lib/stock-symbol-trade-ledger";
import { formatJstTradeDate } from "@/lib/stock-symbol-trade-ledger";
import { downloadStockSymbolTradeLedgerPdf } from "@/lib/stock-symbol-trade-ledger-pdf";

function formatYen(n: number): string {
  return `${Math.round(n).toLocaleString("ja-JP")}円`;
}

function formatPnl(n: number): string {
  const sign = n > 0 ? "+" : n < 0 ? "−" : "";
  return `${sign}${Math.abs(Math.round(n)).toLocaleString("ja-JP")}円`;
}

function pnlClass(n: number | null): string {
  if (n == null) return "text-slate-500";
  if (n > 0) return "text-emerald-300";
  if (n < 0) return "text-rose-300";
  return "text-slate-300";
}

function symbolLabel(symbol: string, name: string): string {
  return name && name !== symbol ? `${symbol} ${name}` : symbol;
}

export default function StockSymbolTradeLedgerPanel({
  ledger,
}: {
  ledger: StockSymbolTradeLedger;
}) {
  const hasRows = ledger.groups.length > 0;
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  async function handlePdfExport() {
    if (!hasRows || exporting) return;
    setExporting(true);
    setExportError(null);
    try {
      await downloadStockSymbolTradeLedgerPdf(ledger);
    } catch {
      setExportError("PDF を出力できませんでした。");
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="mt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
          銘柄別の売買と利益
        </p>
        {hasRows ? (
          <button
            type="button"
            onClick={() => void handlePdfExport()}
            disabled={exporting}
            className="rounded-md border border-cyan-400/30 px-2.5 py-1 text-[11px] font-medium text-cyan-200 transition hover:border-cyan-300/50 hover:bg-cyan-500/10 disabled:opacity-50"
          >
            {exporting ? "PDF作成中…" : "PDF出力"}
          </button>
        ) : null}
      </div>
      {exportError ? (
        <p className="mt-1 text-[11px] text-rose-300">{exportError}</p>
      ) : null}
      <p className="mt-1 text-[11px] text-slate-500">
        これまでの約定を銘柄ごとに買いと売りで突き合わせ、実現した利益を出します。税引後は、特定口座の源泉徴収（所得税等 15.315% と住民税 5%、それぞれ1円未満切り捨て）を差し引いた額です。損失の売りに税はかかりません。未売却の買いは「保有中」です。証券明細がある行は受渡金額（手数料込み）です。年内の損益通算による還付は含めていません。
        {ledger.dryRunOnly ? " いま表示しているのはシミュレーション約定です。" : ""}
      </p>
      {!hasRows ? (
        <p className="mt-2 rounded-xl border border-white/10 px-3 py-3 text-[12px] text-slate-500">
          約定した売買がまだありません。
        </p>
      ) : (
        <div className="mt-2 overflow-x-auto rounded-xl border border-white/10">
          <table className="min-w-full text-left text-[12px]">
            <thead className="bg-white/[0.03] text-slate-500">
              <tr className="border-b border-white/10">
                <th className="px-3 py-2 font-medium">銘柄</th>
                <th className="px-3 py-2 font-medium">買日付</th>
                <th className="px-3 py-2 font-medium">買</th>
                <th className="px-3 py-2 font-medium">買単価</th>
                <th className="px-3 py-2 font-medium">買金額</th>
                <th className="px-3 py-2 font-medium">売日付</th>
                <th className="px-3 py-2 font-medium">売</th>
                <th className="px-3 py-2 font-medium">売単価</th>
                <th className="px-3 py-2 font-medium">売金額</th>
                <th className="px-3 py-2 font-medium">利益</th>
                <th className="px-3 py-2 font-medium">税引後</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5 text-slate-200">
              {ledger.groups.map((g) => (
                <GroupRows key={g.symbol} group={g} />
              ))}
              <tr className="bg-white/[0.06] font-semibold">
                <td className="px-3 py-2" colSpan={4}>
                  総合計
                </td>
                <td className="whitespace-nowrap px-3 py-2">
                  {formatYen(ledger.buyAmountYen)}
                </td>
                <td className="px-3 py-2" colSpan={3} />
                <td className="whitespace-nowrap px-3 py-2">
                  {formatYen(ledger.sellAmountYen)}
                </td>
                <td className={`whitespace-nowrap px-3 py-2 ${pnlClass(ledger.pnlYen)}`}>
                  {formatPnl(ledger.pnlYen)}
                </td>
                <td
                  className={`whitespace-nowrap px-3 py-2 ${pnlClass(ledger.pnlAfterTaxYen)}`}
                >
                  {formatPnl(ledger.pnlAfterTaxYen)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function GroupRows({
  group,
}: {
  group: StockSymbolTradeLedger["groups"][number];
}) {
  return (
    <>
      {group.rows.map((row, i) => (
        <tr key={`${group.symbol}-${row.kind}-${row.buyAt ?? ""}-${row.sellAt ?? ""}-${i}`}>
          <td className="whitespace-nowrap px-3 py-2">
            {symbolLabel(row.symbol, row.name)}
            {row.dryRun ? (
              <span className="ml-1 text-[10px] text-amber-200">dry</span>
            ) : null}
          </td>
          <td className="whitespace-nowrap px-3 py-2">
            {row.buyAt ? formatJstTradeDate(row.buyAt) : "—"}
          </td>
          <td className="px-3 py-2 font-semibold text-sky-300">
            {row.buyAt || row.buyPriceYen != null ? "買" : "—"}
          </td>
          <td className="whitespace-nowrap px-3 py-2">
            {row.buyPriceYen != null ? formatYen(row.buyPriceYen) : "—"}
          </td>
          <td className="whitespace-nowrap px-3 py-2">
            {row.buyAmountYen != null ? row.buyAmountYen.toLocaleString("ja-JP") : "—"}
          </td>
          <td className="whitespace-nowrap px-3 py-2">
            {row.sellAt ? formatJstTradeDate(row.sellAt) : "保有中"}
          </td>
          <td className="px-3 py-2 font-semibold text-rose-300">
            {row.kind === "closed" ? "売" : "—"}
          </td>
          <td className="whitespace-nowrap px-3 py-2">
            {row.sellPriceYen != null ? formatYen(row.sellPriceYen) : "—"}
          </td>
          <td className="whitespace-nowrap px-3 py-2">
            {row.sellAmountYen != null
              ? row.sellAmountYen.toLocaleString("ja-JP")
              : "—"}
          </td>
          <td className={`whitespace-nowrap px-3 py-2 ${pnlClass(row.pnlYen)}`}>
            {row.pnlYen != null ? formatPnl(row.pnlYen) : "—"}
          </td>
          <td className={`whitespace-nowrap px-3 py-2 ${pnlClass(row.pnlAfterTaxYen)}`}>
            {row.pnlAfterTaxYen != null ? formatPnl(row.pnlAfterTaxYen) : "—"}
          </td>
        </tr>
      ))}
      <tr className="bg-white/[0.03] font-semibold text-slate-100">
        <td className="whitespace-nowrap px-3 py-2">{group.symbol} 合計</td>
        <td className="px-3 py-2" colSpan={3} />
        <td className="whitespace-nowrap px-3 py-2">
          {group.buyAmountYen.toLocaleString("ja-JP")}
        </td>
        <td className="px-3 py-2" colSpan={3} />
        <td className="whitespace-nowrap px-3 py-2">
          {group.sellAmountYen > 0
            ? group.sellAmountYen.toLocaleString("ja-JP")
            : "—"}
        </td>
        <td className={`whitespace-nowrap px-3 py-2 ${pnlClass(group.pnlYen)}`}>
          {group.closedCount > 0 ? formatPnl(group.pnlYen) : "—"}
        </td>
        <td className={`whitespace-nowrap px-3 py-2 ${pnlClass(group.pnlAfterTaxYen)}`}>
          {group.closedCount > 0 ? formatPnl(group.pnlAfterTaxYen) : "—"}
        </td>
      </tr>
    </>
  );
}

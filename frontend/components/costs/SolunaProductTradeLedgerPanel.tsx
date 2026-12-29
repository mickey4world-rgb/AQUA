"use client";

import { useState } from "react";
import type { SolunaProductTradeLedger } from "@/lib/soluna-product-trade-ledger";
import {
  formatJstTradeDate,
  formatSolunaUnitPrice,
  solunaProductCode,
} from "@/lib/soluna-product-trade-ledger";
import { downloadSolunaProductTradeLedgerPdf } from "@/lib/soluna-product-trade-ledger-pdf";
import { costsPanelClass } from "@/lib/analytics-utils";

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

function symbolLabel(product: string, name: string): string {
  const code = solunaProductCode(product);
  return name && name !== code ? `${code} ${name}` : code;
}

export default function SolunaProductTradeLedgerPanel({
  ledger,
}: {
  ledger: SolunaProductTradeLedger;
}) {
  const hasRows = ledger.groups.length > 0;
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  async function handlePdfExport() {
    if (!hasRows || exporting) return;
    setExporting(true);
    setExportError(null);
    try {
      await downloadSolunaProductTradeLedgerPdf(ledger);
    } catch {
      setExportError("PDF を出力できませんでした。");
    } finally {
      setExporting(false);
    }
  }

  return (
    <section className={`${costsPanelClass} p-5`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-[10px] uppercase tracking-[0.2em] text-amber-300/80">
            4 · Ledger
          </p>
          <h3 className="mt-1 text-lg font-semibold text-white">銘柄別の売買と利益</h3>
        </div>
        {hasRows ? (
          <button
            type="button"
            onClick={() => void handlePdfExport()}
            disabled={exporting}
            className="rounded-md border border-amber-400/30 px-2.5 py-1 text-[11px] font-medium text-amber-200 transition hover:border-amber-300/50 hover:bg-amber-500/10 disabled:opacity-50"
          >
            {exporting ? "PDF作成中…" : "PDF出力"}
          </button>
        ) : null}
      </div>
      {exportError ? (
        <p className="mt-1 text-[11px] text-rose-300">{exportError}</p>
      ) : null}
      <p className="mt-1 text-[11px] text-slate-500">
        これまでの約定を銘柄ごとに買いと売りで突き合わせ、実現した利益を出します。未売却の買いは「保有中」です。月の切り替えに関係なく、台帳に残っている全期間を出します。
      </p>
      {!hasRows ? (
        <p className="mt-3 text-sm text-slate-500">約定した売買がまだありません。</p>
      ) : (
        <div className="mt-4 max-h-[min(70vh,32rem)] overflow-auto rounded-xl border border-white/10">
          <table className="min-w-full border-separate border-spacing-0 text-left text-[12px]">
            <thead className="text-slate-500">
              <tr>
                <th className="sticky top-0 z-10 border-b border-white/10 bg-slate-950/95 px-3 py-2 font-medium backdrop-blur">銘柄</th>
                <th className="sticky top-0 z-10 border-b border-white/10 bg-slate-950/95 px-3 py-2 font-medium backdrop-blur">買日付</th>
                <th className="sticky top-0 z-10 border-b border-white/10 bg-slate-950/95 px-3 py-2 font-medium backdrop-blur">買</th>
                <th className="sticky top-0 z-10 border-b border-white/10 bg-slate-950/95 px-3 py-2 font-medium backdrop-blur">買単価</th>
                <th className="sticky top-0 z-10 border-b border-white/10 bg-slate-950/95 px-3 py-2 font-medium backdrop-blur">買金額</th>
                <th className="sticky top-0 z-10 border-b border-white/10 bg-slate-950/95 px-3 py-2 font-medium backdrop-blur">売日付</th>
                <th className="sticky top-0 z-10 border-b border-white/10 bg-slate-950/95 px-3 py-2 font-medium backdrop-blur">売</th>
                <th className="sticky top-0 z-10 border-b border-white/10 bg-slate-950/95 px-3 py-2 font-medium backdrop-blur">売単価</th>
                <th className="sticky top-0 z-10 border-b border-white/10 bg-slate-950/95 px-3 py-2 font-medium backdrop-blur">売金額</th>
                <th className="sticky top-0 z-10 border-b border-white/10 bg-slate-950/95 px-3 py-2 font-medium backdrop-blur">利益</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5 text-slate-200">
              {ledger.groups.map((g) => (
                <GroupRows key={g.product} group={g} />
              ))}
            </tbody>
            <tfoot className="font-semibold text-slate-100">
              <tr>
                <td className="sticky bottom-0 z-10 border-t border-white/10 bg-slate-950/95 px-3 py-2 backdrop-blur" colSpan={4}>
                  総合計
                </td>
                <td className="sticky bottom-0 z-10 whitespace-nowrap border-t border-white/10 bg-slate-950/95 px-3 py-2 backdrop-blur">
                  {formatYen(ledger.buyAmountYen)}
                </td>
                <td className="sticky bottom-0 z-10 border-t border-white/10 bg-slate-950/95 px-3 py-2 backdrop-blur" colSpan={3} />
                <td className="sticky bottom-0 z-10 whitespace-nowrap border-t border-white/10 bg-slate-950/95 px-3 py-2 backdrop-blur">
                  {formatYen(ledger.sellAmountYen)}
                </td>
                <td className={`sticky bottom-0 z-10 whitespace-nowrap border-t border-white/10 bg-slate-950/95 px-3 py-2 backdrop-blur ${pnlClass(ledger.pnlYen)}`}>
                  {formatPnl(ledger.pnlYen)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </section>
  );
}

function GroupRows({
  group,
}: {
  group: SolunaProductTradeLedger["groups"][number];
}) {
  return (
    <>
      {group.rows.map((row, i) => (
        <tr key={`${group.product}-${row.kind}-${row.buyAt ?? ""}-${row.sellAt ?? ""}-${i}`}>
          <td className="whitespace-nowrap px-3 py-2">
            {symbolLabel(row.product, row.name)}
          </td>
          <td className="whitespace-nowrap px-3 py-2">
            {row.buyAt ? formatJstTradeDate(row.buyAt) : "—"}
          </td>
          <td className="px-3 py-2 font-semibold text-sky-300">
            {row.buyAt || row.buyPriceYen != null ? "買" : "—"}
          </td>
          <td className="whitespace-nowrap px-3 py-2">
            {row.buyPriceYen != null
              ? formatSolunaUnitPrice(row.product, row.buyPriceYen)
              : "—"}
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
            {row.sellPriceYen != null
              ? formatSolunaUnitPrice(row.product, row.sellPriceYen)
              : "—"}
          </td>
          <td className="whitespace-nowrap px-3 py-2">
            {row.sellAmountYen != null
              ? row.sellAmountYen.toLocaleString("ja-JP")
              : "—"}
          </td>
          <td className={`whitespace-nowrap px-3 py-2 ${pnlClass(row.pnlYen)}`}>
            {row.pnlYen != null ? formatPnl(row.pnlYen) : "—"}
          </td>
        </tr>
      ))}
      <tr className="bg-white/[0.03] font-semibold text-slate-100">
        <td className="whitespace-nowrap px-3 py-2">
          {solunaProductCode(group.product)} 合計
        </td>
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
      </tr>
    </>
  );
}

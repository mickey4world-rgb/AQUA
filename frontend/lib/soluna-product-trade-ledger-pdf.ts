"use client";

import type { SolunaProductTradeLedger } from "@/lib/soluna-product-trade-ledger";
import {
  SOLUNA_LEDGER_PRINT_HEIGHT_PX,
  SOLUNA_LEDGER_PRINT_WIDTH_PX,
  buildSolunaLedgerPrintBodyRows,
  buildSolunaLedgerPrintPageHtml,
  solunaLedgerPdfFileName,
} from "@/lib/soluna-product-trade-ledger-print";
import { formatJstPrintedAt } from "@/lib/stock-symbol-trade-ledger-print";

function paginateRows(
  host: HTMLElement,
  ledger: SolunaProductTradeLedger,
  printedAt: string,
): HTMLElement[] {
  const rows = buildSolunaLedgerPrintBodyRows(ledger);
  const pages: string[][] = [[]];
  const probe = document.createElement("div");
  host.appendChild(probe);

  const fits = (pageIndex: number, bodyRows: string[]) => {
    probe.innerHTML = buildSolunaLedgerPrintPageHtml({
      ledger,
      bodyRows,
      pageIndex,
      pageCount: 1,
      printedAt,
    });
    const page = probe.firstElementChild as HTMLElement | null;
    return (page?.scrollHeight ?? 0) <= SOLUNA_LEDGER_PRINT_HEIGHT_PX;
  };

  for (const row of rows) {
    const current = pages[pages.length - 1]!;
    const next = [...current, row];
    if (current.length > 0 && !fits(pages.length - 1, next)) {
      pages.push([row]);
    } else {
      current.push(row);
    }
  }

  probe.remove();
  host.innerHTML = pages
    .map((bodyRows, pageIndex) =>
      buildSolunaLedgerPrintPageHtml({
        ledger,
        bodyRows,
        pageIndex,
        pageCount: pages.length,
        printedAt,
      }),
    )
    .join("");
  return [...host.querySelectorAll<HTMLElement>("[data-ledger-print-page]")];
}

export async function buildSolunaProductTradeLedgerPdfBlob(
  ledger: SolunaProductTradeLedger,
): Promise<Blob> {
  if (ledger.groups.length === 0) {
    throw new Error("出力できる売買がありません。");
  }

  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
    import("html2canvas"),
    import("jspdf"),
  ]);

  const printedAt = formatJstPrintedAt();
  const host = document.createElement("div");
  host.setAttribute("data-soluna-ledger-print-host", "1");
  host.style.position = "fixed";
  host.style.left = "-12000px";
  host.style.top = "0";
  host.style.width = `${SOLUNA_LEDGER_PRINT_WIDTH_PX}px`;
  host.style.background = "#ffffff";
  document.body.appendChild(host);

  try {
    const pages = paginateRows(host, ledger, printedAt);
    const pdf = new jsPDF({
      orientation: "landscape",
      unit: "px",
      format: [SOLUNA_LEDGER_PRINT_WIDTH_PX, SOLUNA_LEDGER_PRINT_HEIGHT_PX],
    });

    for (let i = 0; i < pages.length; i += 1) {
      const canvas = await html2canvas(pages[i]!, {
        backgroundColor: "#ffffff",
        scale: 1.5,
        useCORS: true,
        width: SOLUNA_LEDGER_PRINT_WIDTH_PX,
        windowWidth: SOLUNA_LEDGER_PRINT_WIDTH_PX,
      });
      const img = canvas.toDataURL("image/jpeg", 0.86);
      if (i > 0) pdf.addPage();
      pdf.addImage(
        img,
        "JPEG",
        0,
        0,
        SOLUNA_LEDGER_PRINT_WIDTH_PX,
        SOLUNA_LEDGER_PRINT_HEIGHT_PX,
      );
    }

    return pdf.output("blob");
  } finally {
    host.remove();
  }
}

export async function downloadSolunaProductTradeLedgerPdf(
  ledger: SolunaProductTradeLedger,
): Promise<void> {
  const blob = await buildSolunaProductTradeLedgerPdfBlob(ledger);
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = solunaLedgerPdfFileName();
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

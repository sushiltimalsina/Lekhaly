"use client";

import * as React from "react";
import { ChevronDown, Download, Printer } from "lucide-react";
import { Button } from "@lekhaly/ui";
import { getDraftVoucherNumbers, type VoucherDraftNumberPrefixes } from "@/lib/voucher-draft-numbering";

type ExportRow = Record<string, string | number>;
type ExportColumn = { key: string; label: string };
type Props = {
  title: string;
  loadRows: () => Promise<any[]>;
  columns: ExportColumn[];
  draftPrefixes: VoucherDraftNumberPrefixes;
  formatRows?: (rows: any[], draftNumbers: Map<string, string>) => ExportRow[];
};

function dateOnly(value: unknown): string {
  if (!value) return "";
  const text = String(value);
  const datePart = text.match(/^\d{4}-\d{2}-\d{2}/)?.[0];
  if (datePart) return datePart;

  const date = value instanceof Date ? value : new Date(text);
  if (Number.isNaN(date.getTime())) return text;
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function toExportRows(vouchers: any[], columns: ExportColumn[], draftNumbers: Map<string, string>): ExportRow[] {
  return vouchers.map((voucher, index) => {
    const lines = Array.isArray(voucher.lines) ? voucher.lines : [];
    const debitLine = lines.find((line: any) => Number(line.debit || 0) > 0);
    const creditLine = lines.find((line: any) => Number(line.credit || 0) > 0);
    const debit = lines.reduce((sum: number, line: any) => sum + Number(line.debit || 0), 0);
    const credit = lines.reduce((sum: number, line: any) => sum + Number(line.credit || 0), 0);
    const accountNames = lines.map((line: any) => line.account?.name || line.accountName).filter(Boolean);
    const values: ExportRow = {
      sno: index + 1,
      date: dateOnly(voucher.voucherDate),
      voucherNo: voucher.status === "draft"
        ? draftNumbers.get(voucher.id) || ""
        : voucher.voucherNumber || voucher.voucherNo || "",
      type: String(voucher.voucherType || "").replace(/_/g, " "),
      status: voucher.status || "",
      party: voucher.party?.name || voucher.partyName || "",
      particulars: voucher.party?.name || voucher.partyName || accountNames[0] || "",
      debitAccount: debitLine?.account?.name || debitLine?.accountName || "",
      creditAccount: creditLine?.account?.name || creditLine?.accountName || "",
      amount: Number(voucher.amount || (voucher.voucherType === "receipt" ? credit : debit)),
      debit,
      credit,
      memo: lines[0]?.description || voucher.memo || "",
      additionalNote: voucher.additionalNote || "",
      postedAt: dateOnly(voucher.postedAt),
    };

    const row: ExportRow = {};
    for (const column of columns) {
      row[column.label] = values[column.key] ?? "";
    }
    return row;
  });
}

function escapeHtml(value: unknown) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character] || character);
}

function safeFilename(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "vouchers";
}

export default function VoucherListActions({ title, loadRows, columns, draftPrefixes, formatRows }: Props) {
  const [menuOpen, setMenuOpen] = React.useState(false);
  const [menuPinned, setMenuPinned] = React.useState(false);
  const [working, setWorking] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const menuRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (!menuPinned) return;

    function handleOutsideClick(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
        setMenuPinned(false);
      }
    }

    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, [menuPinned]);

  async function runAction(format: "pdf" | "excel" | "csv" | "print") {
    setMenuOpen(false);
    setMenuPinned(false);
    if (columns.length === 0) {
      setError("Select at least one visible column to export or print.");
      return;
    }
    setWorking(true);
    setError(null);
    let printFrame: HTMLIFrameElement | null = null;

    try {
      if (format === "print") {
        printFrame = document.createElement("iframe");
        printFrame.title = `${title} print view`;
        printFrame.setAttribute("aria-hidden", "true");
        printFrame.style.position = "fixed";
        printFrame.style.right = "0";
        printFrame.style.bottom = "0";
        printFrame.style.width = "1px";
        printFrame.style.height = "1px";
        printFrame.style.border = "0";
        document.body.appendChild(printFrame);
      }

      const vouchers = await loadRows();
      const draftNumbers = getDraftVoucherNumbers(vouchers, draftPrefixes);
      const rows = formatRows
        ? formatRows(vouchers, draftNumbers)
        : toExportRows(vouchers, columns, draftNumbers);
      const headers = columns.map((column) => column.label);
      const filename = safeFilename(title);

      if (format === "print") {
        if (!printFrame?.contentWindow) throw new Error("Unable to prepare the print view.");
        const tableRows = rows.map((row) => `<tr>${headers.map((header) => `<td>${escapeHtml(row[header])}</td>`).join("")}</tr>`).join("");
        const printHtml = `<!doctype html><html><head><title>${escapeHtml(title)}</title><style>
          body{font-family:Arial,sans-serif;color:#111;padding:24px}h1{font-size:20px;margin:0 0 6px}
          p{font-size:11px;color:#555;margin:0 0 18px}table{border-collapse:collapse;width:100%;font-size:9px}
          th,td{border:1px solid #bbb;padding:6px;text-align:left;vertical-align:top}th{background:#eee}
          @media print{body{padding:0}thead{display:table-header-group}tr{break-inside:avoid}}
        </style></head><body><h1>${escapeHtml(title)}</h1><p>Generated ${escapeHtml(dateOnly(new Date()))} · ${rows.length} records</p>
        <table><thead><tr>${headers.map((header) => `<th>${escapeHtml(header)}</th>`).join("")}</tr></thead><tbody>${tableRows}</tbody></table>
        </body></html>`;
        const printWindow = printFrame.contentWindow;
        printWindow.document.open();
        printWindow.document.write(printHtml);
        printWindow.document.close();
        printWindow.onafterprint = () => printFrame?.remove();
        printWindow.focus();
        window.setTimeout(() => printWindow.print(), 250);
        window.setTimeout(() => printFrame?.remove(), 60_000);
        return;
      }

      if (format === "pdf") {
        const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([
          import("jspdf"),
          import("jspdf-autotable"),
        ]);
        const document = new jsPDF({ orientation: "landscape" });
        document.setFontSize(15);
        document.text(title, 14, 15);
        autoTable(document, {
          head: [headers],
          body: rows.map((row) => headers.map((header) => String(row[header] ?? ""))),
          startY: 22,
          styles: { fontSize: 7, cellPadding: 2 },
          headStyles: { fillColor: [31, 41, 55] },
        });
        document.save(`${filename}.pdf`);
        return;
      }

      const { utils, writeFile } = await import("xlsx");
      const safeRows = rows.map((row) => Object.fromEntries(
        Object.entries(row).map(([key, value]) => [
          key,
          typeof value === "string" && /^[=+\-@\t\r]/.test(value) ? `'${value}` : value,
        ])
      ));
      const workbook = utils.book_new();
      const worksheet = utils.json_to_sheet(safeRows, { header: headers });
      utils.book_append_sheet(workbook, worksheet, title.slice(0, 31) || "Vouchers");

      if (format === "excel") {
        writeFile(workbook, `${filename}.xlsx`);
      } else {
        const csv = utils.sheet_to_csv(worksheet);
        const url = URL.createObjectURL(new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8" }));
        const link = document.createElement("a");
        link.href = url;
        link.download = `${filename}.csv`;
        link.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
    } catch (actionError) {
      printFrame?.remove();
      setError(actionError instanceof Error ? actionError.message : "Unable to prepare the requested output.");
    } finally {
      setWorking(false);
    }
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex items-center gap-2">
        <div
          ref={menuRef}
          className="relative"
        >
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            disabled={working}
            onClick={() => {
              setError(null);
              setMenuPinned((pinned) => {
                const nextPinned = !pinned;
                setMenuOpen(nextPinned);
                return nextPinned;
              });
            }}
          >
            <Download className="mr-2 h-4 w-4" />
            Export
            <ChevronDown className="ml-2 h-3.5 w-3.5" />
          </Button>
          {menuOpen && (
            <div
              role="menu"
              className="absolute right-0 top-full z-[120] mt-1 min-w-32 rounded-xl border border-slate-200 bg-white p-1 shadow-xl dark:border-slate-700 dark:bg-slate-900"
            >
              {(["pdf", "excel", "csv"] as const).map((format) => (
                <button
                  key={format}
                  type="button"
                  role="menuitem"
                  disabled={working}
                  onClick={() => void runAction(format)}
                  className="block w-full rounded-lg px-3 py-2 text-left text-xs font-semibold capitalize text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  {format === "excel" ? "Excel" : format.toUpperCase()}
                </button>
              ))}
            </div>
          )}
        </div>
        <Button type="button" variant="outline" size="sm" disabled={working} onClick={() => void runAction("print")}>
          <Printer className="mr-2 h-4 w-4" />
          {working ? "Preparing..." : "Print"}
        </Button>
      </div>
      {error && <span role="alert" className="max-w-64 text-right text-xs text-red-600 dark:text-red-400">{error}</span>}
    </div>
  );
}

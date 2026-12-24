"use client";

import { useState } from "react";
import { Download } from "lucide-react";
import { styleExcelSheet } from "@/lib/excel-style";

type Column = { key: string; label: string };
export default function TrackerExcel({ name, columns, rows, worksheetName = "Tracker", className = "sheet-bottom tracker-excel-actions" }: {
  name: string;
  columns: readonly Column[];
  rows: readonly object[];
  worksheetName?: string;
  className?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function download() {
    setBusy(true);
    setMessage("");
    try {
      const { Workbook } = await import("exceljs");
      const workbook = new Workbook();
      const sheet = workbook.addWorksheet(worksheetName);
      sheet.columns = columns.map(column => ({ key: column.key, header: column.label, width: 24 }));
      sheet.views = [{ state: "frozen", ySplit: 1 }];
      for (const row of rows) {
        sheet.addRow(Object.fromEntries(columns.map(({key}) => {
          const value = (row as Record<string, unknown>)[key];
          return [key, Array.isArray(value) ? value.join(", ") : value ?? ""];
        })));
      }
      styleExcelSheet(sheet);
      const bytes = await workbook.xlsx.writeBuffer();
      const url = URL.createObjectURL(new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = name + ".xlsx";
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setMessage("Excel download failed. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return <div className={className}>
    <div className="documents-actions">
      <button type="button" className="btn primary" disabled={busy} onClick={() => void download()}><Download size={15}/>Download Excel</button>
    </div>
    {message && <span role="status">{message}</span>}
  </div>;
}

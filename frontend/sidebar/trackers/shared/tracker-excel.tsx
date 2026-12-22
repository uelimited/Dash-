"use client";

import { useRef, useState } from "react";
import { Download, Upload } from "lucide-react";
import { styleExcelSheet } from "@/lib/excel-style";

type Column = { key: string; label: string };
type ImportSheet = {
  parse: (row: Record<string, unknown>) => unknown;
  save: (row: unknown) => Promise<void>;
  refresh: () => Promise<void>;
};

export default function TrackerExcel({ name, columns, rows, importer, worksheetName = "Tracker", className = "sheet-bottom tracker-excel-actions" }: {
  name: string;
  columns: readonly Column[];
  rows: readonly object[];
  importer?: ImportSheet;
  worksheetName?: string;
  className?: string;
}) {
  const fileInput = useRef<HTMLInputElement>(null);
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

  async function upload(file: File) {
    if (!importer) return;
    setBusy(true);
    setMessage("");
    let saved = 0;
    try {
      if (!/\.xlsx$/i.test(file.name) || file.size > 5 * 1024 * 1024) throw new Error("Choose an .xlsx file up to 5 MB.");
      const { Workbook } = await import("exceljs");
      const workbook = new Workbook();
      await workbook.xlsx.load(await file.arrayBuffer());
      const sheet = workbook.worksheets[0];
      if (!sheet || sheet.rowCount > 501) throw new Error("Choose a workbook with up to 500 data rows.");
      const headers = new Map<string, number>();
      sheet.getRow(1).eachCell((cell, index) => headers.set(cell.text.trim().toLowerCase(), index));
      if (!columns.every(column => headers.has(column.label.toLowerCase()))) {
        throw new Error("Use Download Excel to get the current WMS column headers.");
      }
      const records: unknown[] = [];
      sheet.eachRow((row, index) => {
        if (index === 1) return;
        const cells = columns.map(({key,label}) => {
          const cell = row.getCell(headers.get(label.toLowerCase())!);
          return [key, cell.value instanceof Date ? cell.value.toISOString().slice(0, 10) : cell.text.trim()] as const;
        });
        if (!cells.some(([,value]) => value !== "")) return;
        try { records.push(importer.parse(Object.fromEntries(cells))); }
        catch (error) { throw new Error(`Row ${index}: ${error instanceof Error ? error.message : "Invalid data"}`); }
      });
      if (!records.length) throw new Error("The workbook has no records to upload.");
      const documents = records.map(row => String((row as Record<string, unknown>).documentNo).toLowerCase());
      if (new Set(documents).size !== documents.length) throw new Error("Each document number must be unique in the workbook.");
      if (rows.some(row => documents.includes(String((row as Record<string, unknown>).documentNo).toLowerCase()))) {
        throw new Error("Remove existing document numbers from the workbook before uploading new rows.");
      }
      for (const record of records) {
        await importer.save(record);
        saved++;
      }
      setMessage(`Uploaded ${saved} WMS rows.`);
    } catch (error) {
      const detail = error instanceof Error ? error.message : "Please try again.";
      setMessage(saved ? `${saved} rows saved before upload stopped. ${detail}` : detail);
    } finally {
      try { if (saved) await importer.refresh(); } finally { setBusy(false); }
    }
  }

  return <div className={className}>
    <div className="documents-actions">
      <button type="button" className="btn primary" disabled={busy} onClick={() => void download()}><Download size={15}/>Download Excel</button>
      {importer && <>
        <input ref={fileInput} type="file" accept=".xlsx" hidden onChange={event => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (file) void upload(file);
        }}/>
        <button type="button" className="btn" disabled={busy} onClick={() => fileInput.current?.click()}><Upload size={15}/>Upload Excel</button>
      </>}
    </div>
    {message && <span role="status">{message}</span>}
  </div>;
}

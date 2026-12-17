import type {TrackerWorkbookData} from "@/lib/project";
// Shared pieces for "flat" trackers (Drawing, WMS …): one row per item, every value in its own column.
// Used by the frontend sheet and by backend/trackers/flat-repository.ts (validation + DB mapping).

export type FlatKind = "text" | "longtext" | "int" | "date" | "select" | "bool";
export type FlatValue = string | number | boolean | null;
export type FlatValues = Record<string, FlatValue>;
export type FlatField = {
  key: string; column: string; label: string; kind: FlatKind; group: string;
  required?: boolean; max?: number; options?: readonly string[];
};
export type FlatItem = FlatValues & { id: string; projectId: string; position: number; version: number };
export type FlatProject = { id: string; code: string; name: string };
export type FlatPayload = { project: FlatProject | null; items: FlatItem[]; serials?: Record<string,string|number>; workbook?: TrackerWorkbookData };

export class FlatValidationError extends Error { constructor(message: string, public status = 400) { super(message); } }

export const isDate = (v: unknown) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v + "T00:00:00Z"));

/** Validates and normalises one item coming from the browser. Throws FlatValidationError. */
export function validateFlat(fields: FlatField[], input: any, noun: string): FlatValues {
  if (!input || typeof input !== "object") throw new FlatValidationError(`Invalid ${noun}.`);
  const out: FlatValues = {};
  for (const f of fields) {
    let v: any = input[f.key];
    if (f.kind === "bool") { out[f.key] = v === true || v === 1 || v === "1"; continue; }
    if (v === undefined || v === "") v = null;
    if (f.kind === "date") {
      if (v !== null && !isDate(v)) throw new FlatValidationError(`${f.label} must be a valid date.`);
    } else if (f.kind === "int") {
      if (v !== null && (!Number.isInteger(Number(v)) || Number(v) < 0 || Number(v) > 65535)) throw new FlatValidationError(`${f.label} must be a whole number.`);
      v = v === null ? null : Number(v);
    } else if (f.kind === "select") {
      if (f.key === "service" || f.key === "discipline") {
        v = typeof v === "string" ? v.trim() : null;
        if (!v || v.length > 60 || /[\x00-\x1f\x7f]/.test(v)) throw new FlatValidationError(`Enter a valid ${f.label} of up to 60 characters.`);
      } else { if (v !== null && !f.options!.includes(String(v))) throw new FlatValidationError(`Select a valid ${f.label}.`); }
    } else {
      v = v === null ? "" : String(v).trim();
      if (v.length > (f.max ?? 4000)) throw new FlatValidationError(`${f.label} is too long.`);
    }
    if (f.required && (v === null || v === "")) throw new FlatValidationError(`${f.label} is required.`);
    out[f.key] = v;
  }
  return out;
}

/** A blank item: text fields "", everything else empty. `defaults` sets the starting values. */
export function emptyFlat(fields: FlatField[], defaults: FlatValues = {}): FlatValues {
  return { ...Object.fromEntries(fields.map(f => [f.key, f.kind === "bool" ? false : f.kind === "text" || f.kind === "longtext" ? "" : null])), ...defaults };
}

/** Days from one date to another (or to `asOf` when `to` is empty). */
export function daysBetween(from: string, to: string) {
  return Math.round((Date.parse(to + "T00:00:00Z") - Date.parse(from + "T00:00:00Z")) / 86400000);
}

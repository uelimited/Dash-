import type {TrackerWorkbookData} from "@/lib/project";
// Procurement & Delivery tracker.
// Single source of truth for fields, allowed values, worked-out columns (stage, balance …) and summary counts.
// Used by the frontend page and by backend/trackers/procurement (validation + DB mapping).
import { TDS_SERVICES, INSTALLATION_PRIORITIES, FIX_VALUES, PRIORITIES } from "@/sidebar/trackers/tds/schema";

export const PROC_SERVICES = TDS_SERVICES;
export const FIXES = INSTALLATION_PRIORITIES;
export { PRIORITIES };
export const COMPARISON_STATUSES = ["Under Preparation", "Sent for Approval", "Approved"] as const;
export const RFQ_STATUSES = ["Done", "Pending"] as const;
export const ORDER_TYPES = ["PO", "LOI"] as const;
/** Current stage, in order. Worked out from the dates / quantities, never typed in (same rule as the Excel sheet). */
export const STAGES = ["Not Started", "RFQ Floated", "Comparison Done", "PO / LOI Issued", "Indent Received", "Under Manufacturing", "Part Delivered", "Fully Delivered"] as const;
export const MAX_LOTS = 20;

export type Stage = typeof STAGES[number];

/** One delivery lot: what actually arrived. */
export type ProcLot = {
  lot: number;                   // 1 = Lot 1 …
  requiredQty: number | null;    // older records only; not shown (site need is the item's Material Required Date)
  requiredBy: string | null;     // older records only; not shown
  deliveredQty: number | null;
  deliveryDate: string | null;   // YYYY-MM-DD
  dcNo: string;                  // invoice no.
};

export type ProcItem = {
  id: string;
  projectId: string;
  position: number;
  sNo: number | null;
  service: string;
  documentNo: string;
  description: string;
  installationPriority: string | null;
  priority: string | null;       // A / B / C (shared with the TDS tracker)
  boqQty: string;                // free text: "120", "Incl. in MS pipe rates"
  unit: string;
  tenderMakes: string;
  finalMake: string;
  vendor: string;                // kept for the register screens; not shown in this tracker
  leadTimeDays: number | null;
  rfqDate: string | null;
  quotesReceived: number | null; // kept from the Excel import; not shown
  rfqStatus: string | null;      // Done / Pending
  rfqTargetDate: string | null;
  comparisonDate: string | null;
  comparisonStatus: string | null;
  comparisonTargetDate: string | null;
  poTargetDate: string | null;
  orderType: string | null;
  poNo: string;
  poDate: string | null;
  poReplyDate: string | null;    // older records only; not shown
  orderQty: number | null;
  orderValue: number | null;     // ₹
  indentNo: string;
  indentDate: string | null;
  indentQty: number | null;
  materialRequiredDate: string | null; // when site needs the material
  mfgClearanceDate: string | null;
  remarks: string;
  lots: ProcLot[];
  version: number;
  dashStage?: string;
};

export type ProcProject = { id: string; code: string; name: string };
/** TDS status / proposed makes of the TDS item with the same Document No. */
export type TdsLink = { status: string | null; makes: string[]; priority?: string | null };
export type ProcPayload = { project: ProcProject | null; items: ProcItem[]; tds: Record<string, TdsLink>; serials?: Record<string,string|number>; workbook?: TrackerWorkbookData };

export type ProcItemInput = Omit<ProcItem, "id" | "projectId" | "position" | "version" | "dashStage">;
export type ProcFieldKey = Exclude<keyof ProcItemInput, "lots">;

type FieldKind = "text" | "longtext" | "int" | "qty" | "money" | "date" | "select";
export type ProcField = { key: ProcFieldKey; label: string; short?: string; kind: FieldKind; section: string; required?: boolean; max?: number; options?: readonly string[]; hidden?: boolean };

export const PROC_SECTIONS = ["Material", "RFQ", "Comparison", "PO / LOI", "Site indent", "Manufacturing", "Remarks"] as const;

export const PROC_FIELDS: ProcField[] = [
  { key: "sNo", label: "S. No.", kind: "int", section: "Material" },
  { key: "service", label: "Service", kind: "select", options: PROC_SERVICES, required: true, section: "Material" },
  { key: "description", label: "Description", kind: "text", required: true, max: 500, section: "Material" },
  { key: "documentNo", label: "Document No.", kind: "text", required: true, max: 100, section: "Material" },
  { key: "installationPriority", label: "Installation Priority", kind: "select", options: FIX_VALUES, section: "Material" },
  { key: "priority", label: "Priority", kind: "select", options: PRIORITIES, section: "Material" },
  { key: "boqQty", label: "BOQ Qty", kind: "text", max: 100, section: "Material" },
  { key: "unit", label: "Unit", kind: "text", max: 30, section: "Material" },
  { key: "leadTimeDays", label: "Total Lead Time (Days)", short: "Lead time (days)", kind: "int", section: "Material" },
  { key: "tenderMakes", label: "Tender Makes", kind: "longtext", max: 4000, section: "Material" },
  { key: "finalMake", label: "Final Make", kind: "text", max: 200, section: "Material" },
  { key: "vendor", label: "Vendor / Supplier", kind: "text", max: 200, section: "Material", hidden: true },
  { key: "rfqDate", label: "RFQ Date", kind: "date", section: "RFQ" },
  { key: "rfqStatus", label: "RFQ Status", short: "Status", kind: "select", options: RFQ_STATUSES, section: "RFQ" },
  { key: "rfqTargetDate", label: "RFQ Target Date", short: "Target date", kind: "date", section: "RFQ" },
  { key: "quotesReceived", label: "Quotes Received (Nos)", short: "Quotes", kind: "int", section: "RFQ", hidden: true },
  { key: "comparisonDate", label: "Comparison Date", kind: "date", section: "Comparison" },
  { key: "comparisonStatus", label: "Comparison Status", kind: "select", options: COMPARISON_STATUSES, section: "Comparison" },
  { key: "comparisonTargetDate", label: "Comparison Target Date", short: "Target date", kind: "date", section: "Comparison" },
  { key: "orderType", label: "PO / LOI", short: "Type", kind: "select", options: ORDER_TYPES, section: "PO / LOI" },
  { key: "poNo", label: "PO / LOI No.", short: "No.", kind: "text", max: 100, section: "PO / LOI" },
  { key: "poDate", label: "PO / LOI Released Date", short: "Released date", kind: "date", section: "PO / LOI" },
  { key: "poTargetDate", label: "PO / LOI Target Date", short: "Target date", kind: "date", section: "PO / LOI" },
  { key: "orderQty", label: "Ordered Qty", kind: "qty", section: "PO / LOI" },
  { key: "orderValue", label: "Ordered Value (INR)", short: "Value (INR)", kind: "money", section: "PO / LOI" },
  { key: "poReplyDate", label: "PO Reply Date", short: "Reply date", kind: "date", section: "PO / LOI", hidden: true },
  { key: "indentNo", label: "Indent No.", short: "No.", kind: "text", max: 100, section: "Site indent" },
  { key: "indentDate", label: "Indent Date", short: "Date", kind: "date", section: "Site indent" },
  { key: "indentQty", label: "Indent Qty", short: "Qty", kind: "qty", section: "Site indent" },
  { key: "materialRequiredDate", label: "Material Required Date", short: "Required date", kind: "date", section: "Site indent" },
  { key: "mfgClearanceDate", label: "Mfg. Clearance Date", short: "Clearance date", kind: "date", section: "Manufacturing" },
  { key: "remarks", label: "Remarks", kind: "longtext", max: 4000, section: "Remarks" },
];
export const fieldOf = (key: ProcFieldKey) => PROC_FIELDS.find(f => f.key === key)!;

export const lotLabel = (n: number) => `Lot ${n}`;
export const newLot = (lot: number): ProcLot => ({ lot, requiredQty: null, requiredBy: null, deliveredQty: null, deliveryDate: null, dcNo: "" });

// --- worked-out columns (same formulas as the Excel tracker) --------------------------------
const numeric = (t: string) => /^\s*\d+(\.\d+)?\s*$/.test(t) ? Number(t) : null;
const round = (n: number) => Math.round(n * 1000) / 1000;
type Calc = Pick<ProcItemInput, "orderQty" | "boqQty" | "lots" | "mfgClearanceDate" | "leadTimeDays" | "indentDate" | "poDate" | "comparisonDate" | "rfqDate"> & { dashStage?: string };

/** Total quantity deliveries are measured against: Ordered Qty, else a numeric BOQ Qty. */
export const orderBasis = (v: Pick<Calc, "orderQty" | "boqQty">) => v.orderQty ?? numeric(v.boqQty);
export const totalDelivered = (v: Pick<Calc, "lots">) => round(v.lots.reduce((s, l) => s + (l.deliveredQty ?? 0), 0));
/** Indented by site but not delivered yet. */
export const indentBalance = (v: Pick<Calc, "lots"> & Pick<ProcItemInput, "indentQty">) => v.indentQty === null ? null : round(v.indentQty - totalDelivered(v));
/** Total quantity not delivered yet. */
export function balanceQty(v: Calc) { const b = orderBasis(v); return b ? round(b - totalDelivered(v)) : null; }
export function deliveryPct(v: Calc) { const b = orderBasis(v); return b ? Math.min(1, totalDelivered(v) / b) : null; }
/** Mfg. clearance date + total lead time. */
export function expectedDelivery(v: Pick<Calc, "mfgClearanceDate" | "leadTimeDays">) {
  if (!v.mfgClearanceDate || v.leadTimeDays === null) return null;
  const d = new Date(v.mfgClearanceDate + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + v.leadTimeDays);
  return d.toISOString().slice(0, 10);
}
export function stageOf(v: Calc): Stage {
  const b = orderBasis(v), got = totalDelivered(v);
  if (v.dashStage === "Delivered" || b && b > 0 && got >= b) return "Fully Delivered";
  if (got > 0) return "Part Delivered";
  // Indent and manufacturing only count once the PO / LOI is issued: a site indent can arrive
  // while the item is still at RFQ or comparison, and must not make it look ordered.
  if (v.poDate) {
    if (v.mfgClearanceDate) return "Under Manufacturing";
    if (v.indentDate) return "Indent Received";
    return "PO / LOI Issued";
  }
  if (v.dashStage === "PO sent" || v.dashStage === "LOI sent") return "PO / LOI Issued";
  if (v.comparisonDate || ["In negotiation", "Make final"].includes(v.dashStage ?? "")) return "Comparison Done";
  if (v.rfqDate || v.dashStage === "RFQ sent") return "RFQ Floated";
  return "Not Started";
}
/** PO / LOI target date passed without a PO / LOI date. */
export const poOverdue = (v: Pick<ProcItemInput, "poTargetDate" | "poDate">, today: string) => !!v.poTargetDate && !v.poDate && v.poTargetDate < today;
/** Material required date passed before the indented (or, without an indent qty, the total) quantity was delivered. */
export function deliveryOverdue(v: ProcItemInput, today: string) {
  if (!v.materialRequiredDate || v.materialRequiredDate >= today || stageOf(v) === "Fully Delivered") return false;
  return !v.indentQty || totalDelivered(v) < v.indentQty;
}

// --- summary (the Excel "Summary" sheet) ----------------------------------------------------
export const MILESTONES = [
  { key: "rfq", label: "RFQ floated", done: (v: ProcItemInput) => !!v.rfqDate },
  { key: "comparison", label: "Comparison done", done: (v: ProcItemInput) => !!v.comparisonDate },
  { key: "po", label: "PO / LOI issued", done: (v: ProcItemInput) => !!v.poDate },
  { key: "indent", label: "Indent received", done: (v: ProcItemInput) => !!v.indentDate },
  { key: "mfg", label: "Mfg. clearance", done: (v: ProcItemInput) => !!v.mfgClearanceDate },
  { key: "started", label: "Delivery started", done: (v: ProcItemInput) => totalDelivered(v) > 0 },
  { key: "full", label: "Fully delivered", done: (v: ProcItemInput) => stageOf(v) === "Fully Delivered" },
] as const;

export type ProcCounts = {
  total: number; byStage: Record<Stage, number>; byFix: Record<string, number>;
  poOverdue: number; deliveryOverdue: number; ordered: number; orderValue: number;
  /** One row per package (service) plus the fix-wise rows, each with milestone counts. */
  byService: { name: string; total: number; done: Record<string, number> }[];
};
export function countItems(items: ProcItemInput[], today: string): ProcCounts {
  const stages = items.map(stageOf);
  const row = (name: string, list: ProcItemInput[]) => ({ name, total: list.length, done: Object.fromEntries(MILESTONES.map(m => [m.key, list.filter(m.done).length])) });
  return {
    total: items.length,
    byStage: Object.fromEntries(STAGES.map(s => [s, stages.filter(x => x === s).length])) as Record<Stage, number>,
    byFix: Object.fromEntries(FIX_VALUES.map(f => [f, items.filter(i => i.installationPriority === f).length])),
    poOverdue: items.filter(i => poOverdue(i, today)).length,
    deliveryOverdue: items.filter(i => deliveryOverdue(i, today)).length,
    ordered: items.filter(i => i.poDate).length,
    orderValue: items.reduce((s, i) => s + (i.orderValue ?? 0), 0),
    byService: [...new Set(items.map(item => item.service))].map(s => row(s, items.filter(i => i.service === s))).filter(r => r.total),
  };
}

// --- validation -----------------------------------------------------------------------------
export class ProcValidationError extends Error { constructor(message: string, public status = 400) { super(message); } }

const isDate = (v: unknown) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v + "T00:00:00Z"));
function optionalDate(v: unknown, label: string) {
  if (v === undefined || v === null || v === "") return null;
  if (!isDate(v)) throw new ProcValidationError(`${label} must be a valid date.`);
  return v as string;
}
function optionalNumber(v: unknown, label: string, kind: "int" | "qty" | "money") {
  if (v === undefined || v === null || v === "") return null;
  const n = Number(v), max = kind === "int" ? 65535 : kind === "qty" ? 99999999999 : 99999999999999;
  if (!Number.isFinite(n) || n < 0 || n > max || (kind === "int" && !Number.isInteger(n))) throw new ProcValidationError(`${label} must be ${kind === "int" ? "a whole number" : "a positive number"}.`);
  return kind === "money" ? Math.round(n * 100) / 100 : kind === "qty" ? round(n) : n;
}

/** Validates and normalises an item coming from the browser. Throws ProcValidationError. */
export function validateItemInput(input: any): ProcItemInput {
  if (!input || typeof input !== "object") throw new ProcValidationError("Invalid procurement item.");
  const out: Record<string, unknown> = {};
  for (const f of PROC_FIELDS) {
    let v = input[f.key];
    if (f.kind === "date") v = optionalDate(v, f.label);
    else if (f.kind === "int" || f.kind === "qty" || f.kind === "money") v = optionalNumber(v, f.label, f.kind);
    else if (f.kind === "select") {
      v = v === undefined || v === "" ? null : v;
      if (f.key === "service") {
        v = typeof v === "string" ? v.trim() : null;
        if (!v || v.length > 60 || /[\x00-\x1f\x7f]/.test(v)) throw new ProcValidationError(`Enter a valid ${f.label} of up to 60 characters.`);
      } else { if (v !== null && !f.options!.includes(String(v))) throw new ProcValidationError(`Select a valid ${f.label}.`); }
    } else {
      v = v === undefined || v === null ? "" : String(v).trim();
      if ((v as string).length > (f.max ?? 4000)) throw new ProcValidationError(`${f.label} is too long.`);
    }
    if (f.required && (v === null || v === "")) throw new ProcValidationError(`${f.label} is required.`);
    out[f.key] = v;
  }
  if (!Array.isArray(input.lots) || input.lots.length > MAX_LOTS) throw new ProcValidationError("Invalid delivery lots.");
  const seen = new Set<number>();
  out.lots = input.lots.map((l: any) => {
    const lot = Number(l?.lot), label = lotLabel(lot);
    if (!Number.isInteger(lot) || lot < 1 || lot > MAX_LOTS || seen.has(lot)) throw new ProcValidationError("Each lot number must be unique.");
    seen.add(lot);
    const dcNo = String(l.dcNo ?? "").trim();
    if (dcNo.length > 100) throw new ProcValidationError(`${label} invoice no. is too long.`);
    return {
      lot, requiredQty: optionalNumber(l.requiredQty, `${label} required qty`, "qty"), requiredBy: optionalDate(l.requiredBy, `${label} required-by date`),
      deliveredQty: optionalNumber(l.deliveredQty, `${label} delivered qty`, "qty"), deliveryDate: optionalDate(l.deliveryDate, `${label} delivery date`), dcNo,
    };
  }).sort((a: ProcLot, b: ProcLot) => a.lot - b.lot);
  return out as ProcItemInput;
}

export const emptyItem = (): ProcItemInput => ({
  sNo: null, service: "FPS", documentNo: "", description: "", installationPriority: null, priority: null, boqQty: "", unit: "", tenderMakes: "", finalMake: "", vendor: "",
  leadTimeDays: null, rfqDate: null, rfqStatus: null, rfqTargetDate: null, quotesReceived: null, comparisonDate: null, comparisonStatus: null, comparisonTargetDate: null, poTargetDate: null, orderType: null, poNo: "",
  poDate: null, poReplyDate: null, orderQty: null, orderValue: null, indentNo: "", indentDate: null, indentQty: null, materialRequiredDate: null, mfgClearanceDate: null, remarks: "", lots: [],
});

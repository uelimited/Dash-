// TDS tracker (Material Approval Submittal – MAS format).
// Single source of truth for fields, allowed values and summary counts.
// Used by the frontend page and by backend/trackers/tds (validation + DB mapping).

export const TDS_SERVICES = ["FPS", "PHE", "ELE", "FAVA", "HVAC"] as const;
// "Pending" (not submitted yet) is not stored: it means the latest revision has no status.
export const TDS_STATUSES = ["Under Review", "Approved", "Approved with Comments", "Rejected"] as const;
export const NOT_SUBMITTED = "Pending";
/** Installation priorities offered in menus and filters. */
export const INSTALLATION_PRIORITIES = ["First Fix", "Second Fix", "Last Fix"] as const;
/** Still accepted, so rows imported with "Third Fix" keep saving until someone picks a new value. Not offered any more. */
export const FIX_VALUES = ["First Fix", "Second Fix", "Third Fix", "Last Fix"] as const;
/** Menu choices for one row: the three priorities, plus its current value if it is an older one. */
export const fixChoices = (current: string | null | undefined): string[] =>
  current && !(INSTALLATION_PRIORITIES as readonly string[]).includes(current) ? [...INSTALLATION_PRIORITIES, current] : [...INSTALLATION_PRIORITIES];
export const PRIORITIES = ["A", "B", "C"] as const;
export const MAX_REVISIONS = 20;
export const MAX_PROPOSED_MAKES = 2;

export type TdsStatus = typeof TDS_STATUSES[number];

/** One submission cycle: R0, R1, R2 … each with its own target date, submission date, status and comment. */
export type TdsRevision = {
  revision: number;              // 0 = R0, 1 = R1 …
  targetDate: string | null;     // YYYY-MM-DD
  submissionDate: string | null;
  status: TdsStatus | null;
  replyDate: string | null;
  comment: string;
};

export type TdsItem = {
  id: string;
  projectId: string;
  position: number;
  sNo: number | null;
  service: string;
  documentNo: string;
  description: string;
  quantity: string;              // free text: "120", "As per site", "Incl. in MS pipe rates"
  unit: string;
  tenderMakes: string;
  finalMake: string;
  proposedMakes: string[];       // 1–2 makes chosen from the tender list, or typed under "Others"
  installationPriority: string | null;
  priority: string | null;
  leadTimeDays: number | null;
  remarks: string;
  revisions: TdsRevision[];
  version: number;
};

export type TdsProject = { id: string; code: string; name: string };
export type TdsPayload = {
  projects: TdsProject[]; project: TdsProject | null; items: TdsItem[];
  /** Final make chosen in the Procurement tracker, per Document No. */
  procurementMakes?: Record<string, string>;
  procurementStatuses?: Record<string, string>;
  /** PO / LOI Released Date from the Procurement tracker, per row id and per Document No. (same for the statuses). */
  procurementReleasedDates?: Record<string, string | null>;
  serials?: Record<string,string|number>; workbook?: { columns: {key:string;label:string;group:string}[]; cells: Record<string,Record<string,string|number>> };
};

// Editable item fields (everything except id/project/position/version).
export type TdsItemInput = Omit<TdsItem, "id" | "projectId" | "position" | "version">;

type FieldKind = "text" | "longtext" | "number" | "select" | "makes";
export type TdsField = { key: keyof TdsItemInput; label: string; kind: FieldKind; required?: boolean; max?: number; options?: readonly string[] };

export const TDS_FIELDS: TdsField[] = [
  { key: "sNo", label: "S. No.", kind: "number" },
  { key: "service", label: "Service", kind: "select", options: TDS_SERVICES, required: true },
  { key: "description", label: "Description", kind: "text", required: true, max: 500 },
  { key: "documentNo", label: "Document No.", kind: "text", required: true, max: 100 },
  { key: "quantity", label: "Quantity", kind: "text", max: 100 },
  { key: "unit", label: "Unit", kind: "text", max: 30 },
  { key: "tenderMakes", label: "Tender Makes", kind: "longtext", max: 4000 },
  { key: "finalMake", label: "Final Make", kind: "text", max: 200 },
  { key: "proposedMakes", label: "Proposed Makes", kind: "makes" },
  { key: "installationPriority", label: "Installation Priority", kind: "select", options: FIX_VALUES },
  { key: "priority", label: "Priority", kind: "select", options: PRIORITIES },
  { key: "leadTimeDays", label: "Total Lead Time (Days)", kind: "number" },
  { key: "remarks", label: "Remarks", kind: "longtext", max: 4000 },
];

export const revisionLabel = (n: number) => `R${n}`;
export const newRevision = (revision: number): TdsRevision => ({ revision, targetDate: null, submissionDate: null, status: null, replyDate: null, comment: "" });

export function latestRevision(item: Pick<TdsItem, "revisions">): TdsRevision | null {
  return item.revisions.reduce<TdsRevision | null>((a, r) => !a || r.revision > a.revision ? r : a, null);
}
/** "Latest Status" = status of the latest revision; null means Pending (not submitted yet). */
export const latestStatus = (item: Pick<TdsItem, "revisions">): TdsStatus | null => latestRevision(item)?.status ?? null;

/** Splits the Tender Makes text into choosable make names, grouped by the "Label:" prefix of each line. */
export function tenderMakeOptions(text: string): { label: string; makes: string[] }[] {
  const seen = new Set<string>(), groups: { label: string; makes: string[] }[] = [];
  for (const raw of text.split("\n")) {
    const line = raw.trim(); if (!line) continue;
    const m = line.match(/^([^:/()]{1,60}):\s*(.*)$/);
    const label = m ? m[1].trim() : "", body = m ? m[2] : line;
    // Split on commas and slashes outside brackets, so "ABB (Lumina / Classic)" stays one make.
    const parts: string[] = []; let depth = 0, cur = "";
    for (const ch of body) {
      if (ch === "(" || ch === "[") depth++;
      if (ch === ")" || ch === "]") depth = Math.max(0, depth - 1);
      if ((ch === "," || ch === "/") && depth === 0) { parts.push(cur); cur = ""; } else cur += ch;
    }
    parts.push(cur);
    const makes = parts.map(p => p.trim()).filter(p => p && p !== "—" && !/not in |not named|^reputed|civil item/i.test(p) && !seen.has(p.toLowerCase()));
    makes.forEach(p => seen.add(p.toLowerCase()));
    if (makes.length) groups.push({ label, makes });
  }
  return groups;
}

export type TdsCounts = {
  total: number; submitted: number; notSubmitted: number;
  byStatus: Record<TdsStatus, number>; byFix: Record<string, number>; byPriority: Record<string, number>;
};
export function countItems(items: Pick<TdsItem, "revisions" | "installationPriority" | "priority">[]): TdsCounts {
  const statuses = items.map(latestStatus);
  const tally = <T extends string>(list: readonly T[], pick: (i: typeof items[number]) => string | null) =>
    Object.fromEntries(list.map(v => [v, items.filter(i => pick(i) === v).length])) as Record<T, number>;
  return {
    total: items.length, submitted: statuses.filter(Boolean).length, notSubmitted: statuses.filter(s => !s).length,
    byStatus: Object.fromEntries(TDS_STATUSES.map(s => [s, statuses.filter(x => x === s).length])) as Record<TdsStatus, number>,
    byFix: tally(FIX_VALUES, i => i.installationPriority),
    byPriority: tally(PRIORITIES, i => i.priority),
  };
}

export class TdsValidationError extends Error { constructor(message: string, public status = 400) { super(message); } }

const isDate = (v: unknown) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v + "T00:00:00Z"));
const optionalDate = (v: unknown, label: string) => {
  if (v === undefined || v === null || v === "") return null;
  if (!isDate(v)) throw new TdsValidationError(`${label} must be a valid date.`);
  return v as string;
};

/** Validates and normalises an item coming from the browser. Throws TdsValidationError. */
export function validateItemInput(input: any): TdsItemInput {
  if (!input || typeof input !== "object") throw new TdsValidationError("Invalid TDS item.");
  const out: Record<string, unknown> = {};
  for (const f of TDS_FIELDS) {
    let v = input[f.key];
    if (f.kind === "makes") {
      if (v === undefined || v === null) v = [];
      if (!Array.isArray(v) || v.length > MAX_PROPOSED_MAKES) throw new TdsValidationError(`Choose at most ${MAX_PROPOSED_MAKES} proposed makes.`);
      v = v.map((m: unknown) => String(m ?? "").trim()).filter(Boolean);
      if ((v as string[]).some(m => m.length > 200)) throw new TdsValidationError("A proposed make name is too long.");
      out[f.key] = v; continue;
    }
    if (v === undefined || v === "") v = null;
    if (f.kind === "number") {
      if (v !== null && (!Number.isInteger(Number(v)) || Number(v) < 0 || Number(v) > 65535)) throw new TdsValidationError(`${f.label} must be a whole number.`);
      v = v === null ? null : Number(v);
    } else if (f.kind === "select") {
      if (f.key === "service") {
        v = typeof v === "string" ? v.trim() : null;
        if (!v || v.length > 60 || /[\x00-\x1f\x7f]/.test(v)) throw new TdsValidationError(`Enter a valid ${f.label} of up to 60 characters.`);
      } else { if (v !== null && !f.options!.includes(String(v))) throw new TdsValidationError(`Select a valid ${f.label}.`); }
    } else {
      v = v === null ? "" : String(v).trim();
      if ((v as string).length > (f.max ?? 4000)) throw new TdsValidationError(`${f.label} is too long.`);
    }
    if (f.required && (v === null || v === "")) throw new TdsValidationError(`${f.label} is required.`);
    out[f.key] = v;
  }
  if (!Array.isArray(input.revisions) || input.revisions.length > MAX_REVISIONS) throw new TdsValidationError("Invalid revisions.");
  const seen = new Set<number>();
  out.revisions = input.revisions.map((r: any) => {
    const revision = Number(r?.revision), label = revisionLabel(revision);
    if (!Number.isInteger(revision) || revision < 0 || revision >= MAX_REVISIONS || seen.has(revision)) throw new TdsValidationError("Each revision number must be unique.");
    seen.add(revision);
    const status = r.status || null, comment = String(r.comment ?? "").trim();
    if (status !== null && !(TDS_STATUSES as readonly string[]).includes(status)) throw new TdsValidationError(`Select a valid status for ${label}.`);
    if (comment.length > 4000) throw new TdsValidationError(`${label} comment is too long.`);
    return { revision, targetDate: optionalDate(r.targetDate, `${label} target date`), submissionDate: optionalDate(r.submissionDate, `${label} submission date`),
      status, replyDate: optionalDate(r.replyDate, `${label} reply date`), comment };
  }).sort((a: TdsRevision, b: TdsRevision) => a.revision - b.revision);
  return out as TdsItemInput;
}

export const emptyItem = (): TdsItemInput => ({
  sNo: null, service: "FPS", description: "", documentNo: "", quantity: "", unit: "", tenderMakes: "", proposedMakes: [], finalMake: "",
  installationPriority: null, priority: null, leadTimeDays: null, remarks: "", revisions: [newRevision(0)],
});

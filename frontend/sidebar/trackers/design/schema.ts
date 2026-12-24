// Drawing tracker (shop drawings: GFC received → LOD conversion → submissions R0–R3 → issue to site → as-built).
// Fields, allowed values and worked-out columns (same formulas as the Excel "Drawing Tracker" sheet).
// Used by the frontend sheet and by backend/trackers/drawing.
import {daysBetween,emptyFlat,type FlatField,type FlatValues} from "@/sidebar/trackers/shared/flat";

export const DRAWING_SERVICES = ["FPS", "PHE", "ELE", "FAVA", "HVAC", "MEP (Coordinated)"] as const;
export const DRAWING_TYPES = ["Shop Drawing", "Coordinated Services", "Builder's Work (Sleeves & Cut-outs)", "Schematic / Riser", "Panel GA & Wiring", "Calculation / Report", "Reference only (no submission)"] as const;
export const AREAS = ["GF", "L1", "L2", "L3", "L4", "L5", "L6", "L7", "L8", "L9", "L10", "L11", "L12", "Terrace", "Super Terrace", "Typical Floor", "All Floors", "Shafts", "External", "Fire Pump Room", "PHE Pump Room", "Site"] as const;
export const LODS = ["2D", "LOD 100", "LOD 200", "LOD 300", "LOD 301", "LOD 302", "LOD 350", "LOD 400", "LOD 500"] as const;
/** Consultant review codes. */
export const REVIEW_STATUSES = ["Approved", "Approved with Comments", "Review & Resubmit", "Rejected"] as const;
/** Revision status. "Under Review" is only needed when the submitted date is not known; with a date, empty means under review. */
export const REVISION_STATUSES = ["Under Review", ...REVIEW_STATUSES] as const;
export const ASBUILT_STATUSES = ["Submitted", "Approved", "Approved with Comments", "Review & Resubmit"] as const;
export const REVISIONS = [0, 1, 2, 3] as const;
/** Latest status values, in the order the summary shows them. */
export const LATEST_STATUSES = ["Approved", "Approved with Comments", "Review & Resubmit", "Rejected", "Under Review", "Pending", "For Reference"] as const;
export const REFERENCE_ONLY = "Reference only (no submission)";

const g = { dwg: "Drawing", gfc: "GFC drawing received from client", lod: "Converted to Model", ours: "Our shop drawing", site: "Issue to site", asb: "As-built", rem: "Remarks" };
const rev = (n: number): FlatField[] => [
  { key: `r${n}Submitted`, column: `r${n}_submitted`, label: `R${n} Submitted Date`, kind: "date", group: `Submission R${n}` },
  { key: `r${n}Transmittal`, column: `r${n}_transmittal`, label: `R${n} Submitted No.`, kind: "text", max: 100, group: `Submission R${n}` },
  { key: `r${n}Returned`, column: `r${n}_returned`, label: `R${n} Returned Date`, kind: "date", group: `Submission R${n}` },
  { key: `r${n}Status`, column: `r${n}_status`, label: `R${n} Status`, kind: "select", options: REVISION_STATUSES, group: `Submission R${n}` },
];

export const DRAWING_FIELDS: FlatField[] = [
  { key: "service", column: "service", label: "Service", kind: "select", options: DRAWING_SERVICES, required: true, group: g.dwg },
  { key: "title", column: "title", label: "Drawing Title", kind: "text", max: 300, required: true, group: g.dwg },
  { key: "drawingType", column: "drawing_type", label: "Drawing Type", kind: "select", options: DRAWING_TYPES, required: true, group: g.dwg },
  { key: "area", column: "area", label: "Area / Floor", kind: "select", options: AREAS, group: g.dwg },
  { key: "lodModel", column: "lod_model", label: "Drawing Type", kind: "select", options: LODS, group: g.gfc },
  { key: "refDrawingNo", column: "ref_drawing_no", label: "Ref. Drawing No.", kind: "text", max: 150, group: g.gfc },
  { key: "refRev", column: "ref_rev", label: "Ref. Rev", kind: "text", max: 20, group: g.gfc },
  { key: "receivedDate", column: "received_date", label: "Received Date", kind: "date", group: g.gfc },
  { key: "transmittalIn", column: "transmittal_in", label: "Workflow Number", kind: "text", max: 100, group: g.gfc },
  { key: "lodConvert", column: "lod_convert", label: "Converted to Model", kind: "select", options: LODS, group: g.lod },
  { key: "lodSubmitted", column: "lod_submitted", label: "LOD Submitted Date", kind: "date", group: g.lod },
  { key: "lodTarget", column: "lod_target", label: "LOD Submission Target Date", kind: "date", group: g.lod },
  { key: "lodStatus", column: "lod_status", label: "LOD Latest Status", kind: "select", options: REVIEW_STATUSES, group: g.lod },
  { key: "ourDrawingNo", column: "our_drawing_no", label: "Our Drawing No.", kind: "text", max: 150, group: g.ours },
  { key: "targetSubmission", column: "target_submission", label: "Submission Target Date", kind: "date", group: g.ours },
  ...REVISIONS.flatMap(rev),
  { key: "issuedDate", column: "issued_date", label: "Issued to Site Date", kind: "date", group: g.site },
  { key: "hardCopies", column: "hard_copies", label: "Hard Copies (Nos)", kind: "int", group: g.site },
  { key: "asbuiltRev", column: "asbuilt_rev", label: "As-built Rev", kind: "text", max: 20, group: g.asb },
  { key: "asbuiltDate", column: "asbuilt_date", label: "As-built Submitted Date", kind: "date", group: g.asb },
  { key: "asbuiltStatus", column: "asbuilt_status", label: "As-built Status", kind: "select", options: ASBUILT_STATUSES, group: g.asb },
  { key: "remarks", column: "remarks", label: "Remarks", kind: "longtext", max: 4000, group: g.rem },
];

export const emptyDrawing = () => emptyFlat(DRAWING_FIELDS, { service: "FPS", drawingType: "Shop Drawing" });

// --- worked-out columns (same as the Excel "LATEST STATUS (auto)" columns) -------------------
/** Highest revision with a submitted date or a status, or null. */
export function latestRev(v: FlatValues): number | null {
  for (const n of [...REVISIONS].reverse()) if (v[`r${n}Submitted`] || v[`r${n}Status`]) return n;
  return null;
}
export function latestStatus(v: FlatValues): typeof LATEST_STATUSES[number] {
  if (v.drawingType === REFERENCE_ONLY) return "For Reference";
  const n = latestRev(v);
  if (n === null) return "Pending";
  return (v[`r${n}Status`] as typeof REVISION_STATUSES[number] | null) ?? "Under Review";
}
/** Days the latest submission has been (or was) with the consultant. */
export function daysWithConsultant(v: FlatValues, asOf: string): number | null {
  const n = latestRev(v);
  if (n === null || !v[`r${n}Submitted`]) return null;
  return daysBetween(v[`r${n}Submitted`] as string, (v[`r${n}Returned`] as string | null) ?? asOf);
}
export function approvedDate(v: FlatValues): string | null {
  const s = latestStatus(v), n = latestRev(v);
  return (s === "Approved" || s === "Approved with Comments") && n !== null ? (v[`r${n}Returned`] as string | null) : null;
}
export const submitted = (v: FlatValues) => latestRev(v) !== null;
/** Not submitted yet and the target submission date has passed. */
export const submissionOverdue = (v: FlatValues, asOf: string) => latestStatus(v) === "Pending" && !!v.targetSubmission && (v.targetSubmission as string) < asOf;

export function countDrawings(items: FlatValues[], asOf: string) {
  return {
    total: items.length,
    submitted: items.filter(submitted).length,
    approved: items.filter(v => ["Approved", "Approved with Comments"].includes(latestStatus(v))).length,
    overdue: items.filter(v => submissionOverdue(v, asOf)).length,
  };
}

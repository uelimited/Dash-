// WMS tracker – Work Method Statement control log (one row per method statement).
// Fields and allowed values, same as the Excel "MASTER_DASHBOARD" sheet. Used by the frontend sheet and backend/trackers/wms.
import {emptyFlat,type FlatField,type FlatValues} from "@/sidebar/trackers/shared/flat";

export const WMS_DISCIPLINES = ["FPS", "PHE", "ELE", "ELV", "FAVA", "HVAC"] as const;
/** Same review codes as the Drawing / TDS trackers. Pending = not submitted yet. */
export const WMS_STATUSES = ["Pending", "Under Review", "Approved", "Approved with Comments", "Review & Resubmit", "Rejected"] as const;
export const WMS_PRIORITIES = ["P1", "P2", "P3"] as const;
/** Statuses that count as "submitted": everything except Pending. */
const SUBMITTED = new Set<string>(WMS_STATUSES.filter(s => s !== "Pending"));

export const WMS_FIELDS: FlatField[] = [
  { key: "discipline", column: "discipline", label: "Discipline", kind: "select", options: WMS_DISCIPLINES, required: true, group: "Method statement" },
  { key: "title", column: "title", label: "Method Statement Title", kind: "text", max: 500, required: true, group: "Method statement" },
  { key: "documentNo", column: "document_no", label: "Document No.", kind: "text", max: 100, required: true, group: "Method statement" },
  { key: "priority", column: "priority", label: "Priority", kind: "select", options: WMS_PRIORITIES, group: "Method statement" },
  { key: "targetDate", column: "target_date", label: "Target Date (Tentative)", kind: "date", group: "Submission" },
  { key: "status", column: "status", label: "Status", kind: "select", options: WMS_STATUSES, required: true, group: "Submission" },
  { key: "submissionDate", column: "submission_date", label: "Submission Date", kind: "date", group: "Submission" },
  { key: "replyDate", column: "reply_date", label: "Reply Date", kind: "date", group: "Submission" },
  { key: "consultantComments", column: "consultant_comments", label: "Consultant Comments", kind: "longtext", max: 4000, group: "Submission" },
  { key: "remarks", column: "remarks", label: "Remarks", kind: "longtext", max: 4000, group: "Remarks" },
];

export const emptyWms = () => emptyFlat(WMS_FIELDS, { discipline: "FPS", status: "Pending" });
export const wmsSubmitted = (v: FlatValues) => SUBMITTED.has(String(v.status)) || !!v.submissionDate;
/** Target date passed and not submitted yet. */
export const wmsOverdue = (v: FlatValues, asOf: string) => !wmsSubmitted(v) && !!v.targetDate && (v.targetDate as string) < asOf;

export function countWms(items: FlatValues[], asOf: string) {
  return {
    total: items.length,
    submitted: items.filter(wmsSubmitted).length,
    approved: items.filter(v => v.status === "Approved" || v.status === "Approved with Comments").length,
    overdue: items.filter(v => wmsOverdue(v, asOf)).length,
  };
}

"use client";
import ProcurementTracker from "@/trackers/procurement/procurement-tracker";
import type {PageProps} from "./types";

export default function ProcurementTrackerPage({p}:PageProps){
  return <ProcurementTracker projectId={p.id}/>;
}

"use client";
import WmsTracker from "@/trackers/wms/wms-tracker";
import type {PageProps} from "./types";

export default function WmsTrackerPage({p}:PageProps){
  return <WmsTracker projectId={p.id}/>;
}

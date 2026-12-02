"use client";
import TdsTracker from "@/trackers/tds/tds-tracker";
import type {PageProps} from "./types";

export default function TdsTrackerPage({p,go}:PageProps){
  return <TdsTracker projectId={p.id} onBack={()=>go("trackers")}/>;
}

"use client";
import DrawingTracker from "@/trackers/drawing/drawing-tracker";
import type {PageProps} from "./types";

export default function DrawingTrackerPage({p}:PageProps){
  return <DrawingTracker projectId={p.id}/>;
}

"use client";

import {useSearchParams} from "next/navigation";
import {overviewTrackerScope} from "@/lib/tracker";
import ProjectControl from "@/components/project-control";
import TdsTracker from "@/sidebar/trackers/tds/tds-tracker";
import type {PageProps} from "@/sidebar/page-navigation";

function TrackerPage({p,registerFilters}:PageProps) {
  const fromOverview = useSearchParams().get("scope") === "overview";
  const overviewScope = fromOverview ? overviewTrackerScope(p.items, "tds", registerFilters) : undefined;
  return <>
    <TdsTracker projectId={p.id} overviewScope={overviewScope}/>
  </>;
}

export default function Page() {
  return <ProjectControl view="trackersTds" ProjectPage={TrackerPage} />;
}

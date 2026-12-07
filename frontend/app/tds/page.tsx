"use client";

import {useSearchParams} from "next/navigation";
import {overviewTrackerScope} from "@/lib/tracker";
import ProjectControl from "@/components/project-control";
import TdsImport from "@/components/tds-import";
import TdsTracker from "@/trackers/tds/tds-tracker";
import type {PageProps} from "@/lib/page-navigation";

function TrackerPage({p,go,registerFilters}:PageProps) {
  const fromOverview = useSearchParams().get("scope") === "overview";
  const overviewScope = fromOverview ? overviewTrackerScope(p.items, "tds", registerFilters) : undefined;
  return <>
    <TdsTracker projectId={p.id} overviewScope={overviewScope}/>
    <div className="tds-import-toolbar">
      <TdsImport projectId={p.id}/>
      <button type="button" className="btn" onClick={()=>go("tds")}>Register view</button>
    </div>
  </>;
}

export default function Page() {
  return <ProjectControl view="trackersTds" ProjectPage={TrackerPage} />;
}

"use client";

import {useSearchParams} from "next/navigation";
import {overviewTrackerScope} from "@/lib/tracker";
import ProjectControl from "@/components/project-control";
import TdsImport from "@/components/tds-import";
import ProcurementTracker from "@/trackers/procurement/procurement-tracker";
import type {PageProps} from "@/lib/page-navigation";

function TrackerPage({p,registerFilters}:PageProps) {
  const fromOverview = useSearchParams().get("scope") === "overview";
  const overviewScope = fromOverview ? overviewTrackerScope(p.items, "procurement", registerFilters) : undefined;
  return <>
    <ProcurementTracker projectId={p.id} overviewScope={overviewScope}/>
    <div className="tds-import-toolbar">
      <TdsImport projectId={p.id}/>
    </div>
  </>;
}

export default function Page() {
  return <ProjectControl view="trackersProcurement" ProjectPage={TrackerPage} />;
}

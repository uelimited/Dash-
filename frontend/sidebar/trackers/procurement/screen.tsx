"use client";

import {useSearchParams} from "next/navigation";
import {overviewTrackerScope} from "@/lib/tracker";
import ProjectControl from "@/components/project-control";
import TdsImport from "@/sidebar/trackers/shared/tds-import";
import ProcurementTracker from "@/sidebar/trackers/procurement/procurement-tracker";
import type {PageProps} from "@/sidebar/page-navigation";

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

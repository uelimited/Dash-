"use client";

import ProjectControl from "@/components/project-control";
import WmsTracker from "@/trackers/wms/wms-tracker";
import type {PageProps} from "@/lib/page-navigation";

function TrackerPage({p}:PageProps) {
  return <WmsTracker projectId={p.id}/>;
}

export default function Page() {
  return <ProjectControl view="trackersWms" ProjectPage={TrackerPage} />;
}

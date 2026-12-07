"use client";

import ProjectControl from "@/components/project-control";
import TdsImport from "@/components/tds-import";
import DrawingTracker from "@/trackers/drawing/drawing-tracker";
import type { PageProps } from "@/lib/page-navigation";

function DesignPage({ p }: PageProps) {
  return <>
    <DrawingTracker projectId={p.id} />
    <div className="tds-import-toolbar"><TdsImport projectId={p.id} /></div>
  </>;
}

export default function Page() {
  return <ProjectControl view="design" ProjectPage={DesignPage} />;
}

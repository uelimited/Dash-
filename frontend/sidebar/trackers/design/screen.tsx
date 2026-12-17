"use client";

import ProjectControl from "@/components/project-control";
import TdsImport from "@/sidebar/trackers/shared/tds-import";
import DrawingTracker from "@/sidebar/trackers/design/drawing-tracker";
import type { PageProps } from "@/sidebar/page-navigation";

function DesignPage({ p }: PageProps) {
  return <>
    <DrawingTracker projectId={p.id} />
    <div className="tds-import-toolbar"><TdsImport projectId={p.id} /></div>
  </>;
}

export default function Page() {
  return <ProjectControl view="design" ProjectPage={DesignPage} />;
}

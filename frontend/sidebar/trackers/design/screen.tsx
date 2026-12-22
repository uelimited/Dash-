"use client";

import ProjectControl from "@/components/project-control";
import DrawingTracker from "@/sidebar/trackers/design/drawing-tracker";
import type { PageProps } from "@/sidebar/page-navigation";

function DesignPage({ p }: PageProps) {
  return <>
    <DrawingTracker projectId={p.id} />
  </>;
}

export default function Page() {
  return <ProjectControl view="design" ProjectPage={DesignPage} />;
}

"use client";

import ProjectControl from "@/components/project-control";
import ProjectDocuments from "./project-documents";
import type {PageProps} from "@/sidebar/page-navigation";

function DocumentsPage({p}:PageProps) {
  return <ProjectDocuments projectId={p.id} projectName={p.name} />;
}

export default function Page() {
  return <ProjectControl view="documents" ProjectPage={DocumentsPage} />;
}

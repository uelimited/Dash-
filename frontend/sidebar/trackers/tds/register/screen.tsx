"use client";

import ProjectControl from "@/components/project-control";
import RegisterDashboard from "@/sidebar/trackers/shared/register-dashboard";
import type {PageProps} from "@/sidebar/page-navigation";
function TdsPage({p,workspaceVersion,registerFilters,setRegisterFilters,setDetail,openRow,go}:PageProps){
  return <RegisterDashboard section="tds" project={p} workspaceVersion={workspaceVersion} filters={registerFilters} onFilters={setRegisterFilters} onDetail={setDetail} onEdit={row=>openRow("tds",row)} onAdd={()=>openRow("tds")} onTracker={()=>go("trackersTds")}/>;
}

export default function Page() {
  return <ProjectControl view="tds" ProjectPage={TdsPage}/>;
}

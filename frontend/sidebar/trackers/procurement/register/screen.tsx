"use client";

import ProjectControl from "@/components/project-control";
import RegisterDashboard from "@/sidebar/trackers/shared/register-dashboard";
import type {PageProps} from "@/sidebar/page-navigation";
function ProcurementPage({p,workspaceVersion,registerFilters,setRegisterFilters,setDetail,openRow,go}:PageProps){
  return <RegisterDashboard section="procurement" project={p} workspaceVersion={workspaceVersion} filters={registerFilters} onFilters={setRegisterFilters} onDetail={setDetail} onEdit={row=>openRow("procurement",row)} onAdd={()=>openRow("procurement")} onTracker={()=>go("trackersProcurement")}/>;
}

export default function Page() {
  return <ProjectControl view="procurement" ProjectPage={ProcurementPage}/>;
}

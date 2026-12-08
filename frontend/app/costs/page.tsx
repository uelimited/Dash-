"use client";

import ProjectControl from "@/components/project-control";
import CostDashboard from "@/components/cost-dashboard";
import type {PageProps} from "@/lib/page-navigation";
function CostsPage({p,edit,add,go}:PageProps){
  return <CostDashboard project={p} onEdit={edit} onAdd={add} onContract={()=>go("settings")}/>;
}

export default function Page() {
  return <ProjectControl view="costs" ProjectPage={CostsPage}/>;
}

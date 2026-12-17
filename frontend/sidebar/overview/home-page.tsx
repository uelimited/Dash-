"use client";

import ProjectControl from "@/components/project-control";
import React from "react";
import {Plus} from "lucide-react";
import {money,dateLabel} from "@/lib/project";
import {Status,SectionTitle,Go,Empty} from "@/components/shared/page-ui";
import type {PageProps} from "@/sidebar/page-navigation";
import Overview, {StatusCard} from "./overview";
import {REFERENCE_ONLY} from "@/sidebar/trackers/design/schema";
import {WMS_STATUSES} from "@/sidebar/trackers/wms/schema";
import {chartStatuses} from "@/sidebar/trackers/shared/summary";
function OverviewPage({p,openRow,go}:PageProps){
  const canEdit=true;
  const drawingStatuses=p.design.map(row=>{
    if(row.trackerDrawing?.drawingType===REFERENCE_ONLY || row.kind===REFERENCE_ONLY ||
      String(row.status??"").toLowerCase()==="for reference") return "For reference";
    return !row.status || row.status==="Not started" ? "Pending" : row.status;
  });
  return (<>{canEdit&&!p.items.length&&!p.demo&&<div className="project-start"><div><h2>Add the first project records</h2><p>Share the latest TDS or procurement Excel in chat, or add a material here.</p></div><button className="btn primary" onClick={()=>openRow("tds")}><Plus size={14}/>Add material</button></div>}<Overview project={p} onOpen={(next,...filters)=>go(next==="tds"?"trackersTds":next==="procurement"?"trackersProcurement":next,...filters)} extra={<>
 <StatusCard title="Drawing status" subtitle="Drawing tracker" total={p.design.length}
   done={drawingStatuses.filter(status=>["Approved","Approved with comments"].includes(status)).length}
   statuses={chartStatuses(["Approved","Approved with comments","Under review","In progress","Pending","For reference"]).map(status=>({
     ...status,value:drawingStatuses.filter(value=>value===status.key).length,
   }))}
   doneLabel="Approved" foot="Includes approvals with comments" onOpen={()=>go("design")}/>
 <StatusCard title="WMS status" subtitle="Work method statements" total={p.wms?.length??0}
   done={p.wms?.filter(row=>["Approved","Approved with Comments"].includes(row.status)).length??0}
   statuses={chartStatuses(WMS_STATUSES).map(status=>({...status,value:p.wms?.filter(row=>(status.key==="Pending" ? !row.status || ["Not started","Pending"].includes(row.status) : row.status===status.key)).length??0}))}
   doneLabel="Approved" foot="Includes approvals with comments" onOpen={status=>go("trackersWms","All trades",status??"All statuses")}/>
 </>}/></>);
}

export default function Page() {
  return <ProjectControl view="overview" ProjectPage={OverviewPage}/>;
}

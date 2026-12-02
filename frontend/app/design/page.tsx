"use client";

import ProjectControl from "@/components/project-control";
import React from "react";
import {Plus} from "lucide-react";
import {money,dateLabel} from "@/lib/project";
import {Status,SectionTitle,Go,Empty} from "@/components/shared/page-ui";
import TdsImport from "@/components/tds-import";
import type {PageProps} from "@/lib/page-navigation";

function DesignPage({p,openRow,registerFilters,setRegisterFilters}:PageProps){
  const canEdit=true;
  const query=registerFilters.search.trim().toLowerCase();
  const rows=p.design.filter(row=>!query||[row.id,row.name,row.drawingNo].join(" ").toLowerCase().includes(query));
  return (<section className="surface"><SectionTitle action={canEdit&&<button className="button" onClick={()=>openRow("design")}><Plus size={14}/>Add drawing</button>}>Drawings & BIM</SectionTitle>{query&&<div className="project-section-filters"><button className="btn" onClick={()=>setRegisterFilters({...registerFilters,search:""})}>Show all drawings</button></div>}<div className="table-scroll"><table><thead><tr><th>Document</th><th>Document number</th><th>Trade</th><th>Type</th><th>Revision</th><th>Status</th><th>Target date</th></tr></thead><tbody>{rows.map(r=><tr key={r.id}><td><button className="row-title" onClick={()=>openRow("design",r)} disabled={!canEdit} title={canEdit?"Edit drawing":"View only"}>{r.name}</button></td><td>{r.drawingNo||"—"}</td><td>{r.trade}</td><td>{r.kind}</td><td>{r.revision}</td><td><Status value={r.status}/></td><td>{dateLabel(r.due)}</td></tr>)}</tbody></table>{!rows.length&&<Empty/>}</div>{canEdit&&<div className="tds-import-toolbar"><TdsImport projectId={p.id}/></div>}</section>);
}

export default function Page() {
  return <ProjectControl view="design" ProjectPage={DesignPage}/>;
}

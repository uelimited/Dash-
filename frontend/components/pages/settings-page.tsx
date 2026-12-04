"use client";
import {useAuth,AuthControls} from "@/components/auth-provider";
import React,{useState} from "react";
import {Plus} from "lucide-react";
import {money,dateLabel,gstRate,contractWithGst,marginRate,purchaseBudget,projectStatus,PROJECT_STATUSES,type ProjectStatus} from "@/lib/project";
import {Status,SectionTitle,Go,Empty} from "../shared/page-ui";
import type {PageProps} from "./types";

const STATUS_NOTE:Record<ProjectStatus,string>={"Active":"Live project: counted in the portfolio figures.","On hold":"Work paused. Shown as on hold on the portfolio page.","Discontinued":"Project closed or dropped. Shown as discontinued on the portfolio page."};
export default function ProjectDetailsPage({p,openRow,edit,save}:PageProps){
  const {canEdit}=useAuth();
  const [busy,setBusy]=useState(false);
  const status=projectStatus(p);
  async function setStatus(next:ProjectStatus){
    if(!save||busy||next===status)return;
    setBusy(true);
    try{await save({...p,status:next},`Project marked ${next.toLowerCase()}`);}finally{setBusy(false);}
  }
  return (<section className="surface narrow-surface"><SectionTitle action={canEdit&&<div className="project-detail-actions"><div className="scope-switch project-status-switch" role="group" aria-label="Project status">{PROJECT_STATUSES.map(s=><button key={s} type="button" className={status===s?"active":""} aria-pressed={status===s} disabled={busy||!save} onClick={()=>void setStatus(s)}>{s}</button>)}</div><Go onClick={()=>edit("project",p)}>Edit</Go></div>}>Project details</SectionTitle>
    <p className={`project-status-note status-${status.replace(" ","-").toLowerCase()}`}><b>{status}</b> · {STATUS_NOTE[status]}</p>
    <dl className="detail-list">{[["Project",p.name],["Code",p.code],["Client",p.client],["Location",p.location],["Start",dateLabel(p.start)],["Expected completion",dateLabel(p.end)],["Reporting date",dateLabel(p.asOf)],["Trades",p.trades.join(", ")],["Contract value (excl. GST)",money(p.contract,true)],["GST",`${gstRate(p)}%`],["Project cost (incl. GST)",money(contractWithGst(p),true)],["Margin kept",`${marginRate(p)}%`],["Purchase budget",`${money(purchaseBudget(p),true)} (${100-marginRate(p)}% of project cost)`],["Cost budget",p.budget==null?"—":money(p.budget,true)],["Retention",p.retention==null?"—":p.retention+"%"],["Payment terms",p.paymentDays==null?"—":p.paymentDays+" days"],["Advance",p.advance==null?"—":money(p.advance,true)],["Contract notes",p.notes]].map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v||"—"}</dd></div>)}</dl></section>);
}

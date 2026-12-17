"use client";

import ProjectControl from "@/components/project-control";
import {useState} from "react";
import {deleteWorkspaceProject} from "@/lib/local-workspace";
import {money,dateLabel,projectStatus,gstRate,marginRate,contractWithGst,purchaseBudget} from "@/lib/project";
import {Status,SectionTitle,Go,Empty} from "@/components/shared/page-ui";
import type {PageProps} from "@/sidebar/page-navigation";

function ProjectDetailsPage({p,workspaceVersion,edit}:PageProps){
  const [deleting,setDeleting]=useState(false);
  const [deleteError,setDeleteError]=useState("");

  async function deleteProject() {
    if(!window.confirm(`Delete ${p.name} and its project records and uploaded workbooks? This cannot be undone.`))return;
    setDeleting(true);
    setDeleteError("");
    try {
      await deleteWorkspaceProject(p.id,workspaceVersion);
      window.location.assign("/");
    } catch(error) {
      setDeleteError(error instanceof Error ? error.message : "Project could not be deleted.");
      setDeleting(false);
    }
  }
  return (<section className="surface narrow-surface"><SectionTitle action={<Go onClick={()=>edit("project",p)}>Edit</Go>}>Project details</SectionTitle><dl className="detail-list">{[["Project",p.name],["Code",p.code],["Status",projectStatus(p)],["Client",p.client],["Location",p.location],["Start",dateLabel(p.start)],["Expected completion",dateLabel(p.end)],["Reporting date",dateLabel(p.asOf)],["Trades",p.trades.join(", ")],["Contract value (excl. GST)",money(p.contract,true)],["GST",gstRate(p)+"%"],["Contract value (incl. GST)",money(contractWithGst(p),true)],["Margin kept",marginRate(p)+"%"],["Purchase budget",money(purchaseBudget(p),true)],["Cost budget",p.budget==null?"—":money(p.budget,true)],["Retention",p.retention==null?"—":p.retention+"%"],["Payment terms",p.paymentDays==null?"—":p.paymentDays+" days"],["Advance",p.advance==null?"—":money(p.advance,true)],["Contract notes",p.notes]].map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v||"—"}</dd></div>)}</dl>
    <button type="button" className="btn danger" disabled={deleting} onClick={()=>void deleteProject()}>
      {deleting ? "Deleting…" : "Delete project"}
    </button>
    {deleteError&&<p className="form-error" role="alert">{deleteError}</p>}
  </section>);
}

export default function Page() {
  return <ProjectControl view="settings" ProjectPage={ProjectDetailsPage}/>;
}

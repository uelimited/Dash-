"use client";

import ProjectControl from "@/components/project-control";
import SiteTabs from "@/sidebar/site/site-tabs";
import Records from "@/sidebar/site/site-records";
import SiteLocationsPanel from "./site-locations";
import type { PageProps } from "@/sidebar/page-navigation";
import { dateLabel } from "@/lib/project";
import { Status, SectionTitle } from "@/components/shared/page-ui";
import { useState } from "react";
import { SITE_AREAS } from "@/lib/fields";
function SiteSetup({p,edit,add,saveProject}:PageProps){
  const canEdit=true;
  const [area,setArea]=useState("");
  const [status,setStatus]=useState("");
  const vendors=p.siteVendors??[];
  return <div className="project-section-stack">
    {canEdit&&<div className="project-section-actions"><button className="btn primary" onClick={()=>add("siteSetup")}>Add setup task</button></div>}
    <SiteLocationsPanel p={p} saveProject={saveProject}/>
    <div className="project-setup-grid">{SITE_AREAS.map(areaName=>{
      const tasks=(p.siteSetup??[]).filter(task=>task.area===areaName);
      return <section className="surface" key={areaName}>
        <SectionTitle>{areaName}</SectionTitle>
        <div className="project-setup-lists">{["To do","Done"].map(group=>{
          const rows=tasks.filter(task=>task.status===group);
          return <section key={group}><h3>{group} <small>{rows.length}</small></h3>
            {rows.length?<ul>{rows.map(task=><li key={task.id}>
              {canEdit?<button className="text-link" onClick={()=>edit("siteSetup",task)}>{task.name}</button>:task.name}
              {task.due&&<small>{dateLabel(task.due)}</small>}
              {task.notes&&<p>{task.notes}</p>}
            </li>)}</ul>:<p>No tasks.</p>}
          </section>;
        })}</div>
      </section>;
    })}</div>
    <div className="project-section-filters">
      <label>Area <select value={area} onChange={e=>setArea(e.target.value)}><option value="">All areas</option>{SITE_AREAS.map(item=><option key={item}>{item}</option>)}</select></label>
      <label>Status <select value={status} onChange={e=>setStatus(e.target.value)}><option value="">All statuses</option><option>Needed</option><option>Finalized</option></select></label>
    </div>
    <Records title="Vendors" headers={["Package or service","Area","Status","Vendor","Contact","Target date","Notes"]}
      rows={vendors.filter(vendor=>(!area||vendor.area===area)&&(!status||vendor.status===status))}
      cells={row=>[row.name,row.area,<Status value={row.status}/>,row.vendor||"—",row.contact||"—",dateLabel(row.due),row.notes||"—"]}
      add={canEdit?()=>add("siteVendors"):undefined} addLabel="Add vendor" edit={canEdit?row=>edit("siteVendors",row):undefined}/>
  </div>;
}

function SiteSetupPage(props: PageProps) {
  return <SiteTabs {...props}><SiteSetup {...props}/></SiteTabs>;
}

export default function Page() {
  return <ProjectControl view="site-setup" ProjectPage={SiteSetupPage}/>;
}

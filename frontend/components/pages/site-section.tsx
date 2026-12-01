"use client";
import {useState, type ReactNode} from "react";
import {SITE_AREAS} from "@/lib/fields";
import {dateLabel, type Row} from "@/lib/project";
import {Empty,SectionTitle,Status} from "../shared/page-ui";
import SitePage from "./site-page";
import type {PageProps} from "./types";

function Records({title,headers,rows,cells,add,edit,addLabel}:{
  title:string;headers:string[];rows:Row[];cells:(row:Row)=>ReactNode[];
  add?:()=>void;edit?:(row:Row)=>void;addLabel?:string;
}){
  return <section className="surface">
    <SectionTitle action={add&&<button className="btn" onClick={add}>{addLabel}</button>}>{title}</SectionTitle>
    <div className="table-scroll"><table aria-label={title}>
      <thead><tr>{headers.map(header=><th key={header}>{header}</th>)}{edit&&<th>Actions</th>}</tr></thead>
      <tbody>{rows.map(row=><tr key={row.id}>
        {cells(row).map((cell,index)=><td key={headers[index]}>{cell}</td>)}
        {edit&&<td><button className="text-link" onClick={()=>edit(row)}>Edit</button></td>}
      </tr>)}</tbody>
    </table></div>
    {!rows.length&&<Empty/>}
  </section>;
}

function SiteSetup({p,edit,add}:PageProps){
  const canEdit=true;
  const [area,setArea]=useState("");
  const [status,setStatus]=useState("");
  const vendors=p.siteVendors??[];
  return <div className="project-section-stack">
    {canEdit&&<div className="project-section-actions"><button className="btn primary" onClick={()=>add("siteSetup")}>Add setup task</button></div>}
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

function OrgBranch({row,people,seen,onSelect}:{
  row:Row;people:Row[];seen:ReadonlySet<string>;onSelect:(row:Row)=>void;
}){
  if(seen.has(row.id))return null;
  const path=new Set([...seen,row.id]);
  const reports=people.filter(person=>person.manager===row.id&&!path.has(person.id));
  return <li>
    <button className="site-person" onClick={()=>onSelect(row)}><strong>{row.name||"Vacant role"}</strong><span>{row.role}</span></button>
    {reports.length>0&&<ul>{reports.map(person=><OrgBranch key={person.id} row={person} people={people} seen={path} onSelect={onSelect}/>)}</ul>}
  </li>;
}

function SiteOrg({p,edit,add}:PageProps){
  const canEdit=true;
  const [selected,setSelected]=useState<string>();
  const people=p.sitePeople??[];
  const person=people.find(row=>row.id===selected);
  const roots=people.filter(row=>!people.some(manager=>manager.id===row.manager));
  const manager=people.find(row=>row.id===person?.manager);
  return <section className="surface">
    <SectionTitle action={canEdit&&<button className="btn primary" onClick={()=>add("sitePeople")}>Add person</button>}>Site organisation</SectionTitle>
    {people.length?<div className="site-org-layout">
      <ul aria-label="Reporting hierarchy" className="site-org-tree">{roots.map(row=>
        <OrgBranch key={row.id} row={row} people={people} seen={new Set()} onSelect={row=>setSelected(row.id)}/>
      )}</ul>
      <aside className="site-org-details">
        {person?<><h3>{person.name||"Vacant role"}</h3><p>{person.role}</p>
          {manager&&<p>Reports to {manager.name||manager.role}</p>}
          {person.contact&&<p>{person.contact}</p>}
          {person.notes&&<p>{person.notes}</p>}
          {canEdit&&<button className="btn" onClick={()=>edit("sitePeople",person)}>Edit person</button>}
        </>:<p>Select a person or role to view details.</p>}
      </aside>
    </div>:<p className="empty">No site team recorded yet.</p>}
  </section>;
}

export default function SiteSection(props:PageProps){
  const {p,view,go,edit,add}=props;
  const canEdit=true;
  const [stock,setStock]=useState(()=>view==="site"&&new URLSearchParams(window.location.search).get("tab")==="stock");
  const tabs=[
    {label:"Site progress",target:"site",selected:view==="site"&&!stock},
    {label:"Site setup",target:"site-setup",selected:view==="site-setup"},
    {label:"Site org",target:"site-org",selected:view==="site-org"},
    {label:"Site stock",target:"site",selected:view==="site"&&stock},
  ] as const;
  return <div className="project-section-stack">
    <nav className="project-section-tabs" aria-label="Site views">
      {tabs.map(tab=><button key={tab.label} className={tab.selected?"selected":""} aria-current={tab.selected?"page":undefined}
        onClick={()=>{
          if(tab.target==="site"&&view==="site")setStock(tab.label==="Site stock");
          else if(tab.label==="Site stock")window.location.assign("/site?project="+encodeURIComponent(p.id)+"&tab=stock");
          else go(tab.target);
        }}>{tab.label}</button>)}
    </nav>
    {view==="site-org"?<SiteOrg {...props}/>:view==="site-setup"?<SiteSetup {...props}/>:stock?<SitePage {...props}/>:<>
      <Records title="Fronts" headers={["Front","Trade","Availability","Actual","Planned","Target finish"]}
        rows={p.fronts} cells={row=>[row.name,row.trade,<Status value={row.availability}/>,row.progress==null?"—":row.progress+"%",row.planned==null?"—":row.planned+"%",dateLabel(row.finish)]}
        addLabel="Add front" add={canEdit?()=>add("fronts"):undefined} edit={canEdit?row=>edit("fronts",row):undefined}/>
      <Records title="Key dates" headers={["Milestone","Front","Target date","Status"]}
        rows={p.milestones} cells={row=>[row.name,row.front||"—",dateLabel(row.due),<Status value={row.status}/>]}
        addLabel="Add milestone" add={canEdit?()=>add("milestones"):undefined} edit={canEdit?row=>edit("milestones",row):undefined}/>
    </>}
  </div>;
}

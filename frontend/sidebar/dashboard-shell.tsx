"use client";
import MaterialDetail from "@/components/material-detail";
import Link from "next/link";
import {useRouter,useSearchParams} from "next/navigation";
import { pagePaths, type PageProps } from '@/sidebar/page-navigation';
import type { ComponentType } from 'react';

import {workspaceRequest} from "@/lib/local-workspace";

import React, { useEffect, useRef, useState } from "react";
import { CalendarDays, ClipboardCheck, Compass, LayoutGrid, Files, ShoppingBag, Wallet, Box, Building2, Settings2, ChevronRight, ArrowUpRight, X, Plus, Menu, Check, ArrowLeft, Link as LinkIcon } from "lucide-react";
import { Project, Row, Workspace, ordered, hasBudget, hasOrderValue, variance, money, dateLabel, uid } from "@/lib/project";

import { defaultRow } from "@/lib/fields";
import RecordEditor from "@/components/record-editor";
import RowEditor, {RowHistory} from "@/components/row-editor";
import {emptyRegisterRow} from "@/lib/row-edits";
import {RegisterSection} from "@/lib/register-schema";


import { defaultTrackerFilters } from "@/lib/tracker";
import { comparableOrder } from "@/lib/overview";

type EditableRegister = "recurring"|"expenses"|"bills"|"fronts"|"milestones"|"siteSetup"|"siteVendors"|"sitePeople";

function validManager(people:Row[],person:Row){
  const seen=new Set([person.id]);
  let manager=person.manager;
  while(manager){
    if(seen.has(manager))return false;
    seen.add(manager);
    const record=people.find(row=>row.id===manager);
    if(!record)return false;
    manager=record.manager;
  }
  return true;
}

const navigation = [
  {id:"overview",label:"Overview",icon:LayoutGrid},
  {id:"focus",label:"Next focus",icon:Compass},
  {id:"trackersTds",label:"TDS",icon:Files},
  {id:"design",label:"Design",icon:Box},
  {id:"trackersWms",label:"WMS",icon:ClipboardCheck},
  {id:"trackersProcurement",label:"Procurement",icon:ShoppingBag},
  {id:"costs",label:"Costs",icon:Wallet},
  {id:"monthly",label:"Weekly targets",icon:CalendarDays},
  {id:"site",label:"Site",icon:Building2},
] as const;
const titles:Record<PageProps["view"],string>={overview:"Overview",focus:"Next focus","site-org":"Site org","site-setup":"Site setup","site-stock":"Site stock",tds:"Technical submissions",procurement:"Procurement",costs:"Project costs",design:"Drawing tracker",monthly:"Weekly targets",site:"Site",settings:"Project details",trackersTds:"TDS tracker",trackersProcurement:"Procurement & Delivery tracker",trackersWms:"WMS tracker",documents:"Project documents"};

export default function Dashboard({workspace,version,projectId,view,ProjectPage}:{workspace:Workspace;version:React.MutableRefObject<number>;projectId:string;view:PageProps["view"];ProjectPage:ComponentType<PageProps>}){
  const canEdit=true;
  const router=useRouter();
  const query=useSearchParams();
  const showPlan=query.get("tab")==="plan";
  const weeklyTargetsQuery=new URLSearchParams(query.toString());
  weeklyTargetsQuery.delete("tab");
  const weeklyPlanQuery=new URLSearchParams(weeklyTargetsQuery);
  weeklyPlanQuery.set("tab","plan");
  const [registerFilters,setRegisterFilters]=useState(()=>{
    const trades=query.getAll("trade").filter(trade=>trade&&trade!=="All trades");
    return {...defaultTrackerFilters,trades,...Object.fromEntries(["status","workStage","budget","search"].flatMap(key=>query.has(key)?[[key,query.get(key)!]]:[]))};
  });
  const [drawer,setDrawer]=useState<{kind:string,row:Row,isNew?:boolean}|null>(null);
  const [rowEditor,setRowEditor]=useState<{section:RegisterSection,row:Row,isNew?:boolean}|null>(null);
  const [detail,setDetail]=useState<Row|null>(null);
  const ready=canEdit;
  const [saving,setSaving]=useState(false);
  const [error,setError]=useState("");
  const [message,setMessage]=useState("");
  const [mobileNav,setMobileNav]=useState(false);
  const p=workspace.projects.find(project=>project.id===projectId)!;

  const parentNav: Partial<Record<PageProps["view"], PageProps["view"]>> = {
    tds: "trackersTds",
    procurement: "trackersProcurement",
    "site-setup": "site",
    "site-org": "site",
    "site-stock": "site",
  };
  const activeNav = parentNav[view] ?? view;

  useEffect(()=>{if(message){const timer=setTimeout(()=>setMessage(""),3000);return()=>clearTimeout(timer);}},[message]);

  function go(next:PageProps["view"],selectedTrade="All trades",selectedStatus="All statuses",workStage="All work stages",selectedBudget="All budgets"){
    const query=new URLSearchParams({project:projectId,trade:selectedTrade,status:selectedStatus,workStage,budget:selectedBudget});
    if (view === "overview" && (next === "trackersTds" || next === "trackersProcurement")) {
      query.set("scope", "overview");
    }
    router.push(pagePaths[next]+"?"+query.toString());
  }
  async function saveProject(next:Project,description:string){
    if(saving)return false;
    setSaving(true);setError("");
    const changed={...next,history:[{id:uid(),name:description,date:new Date().toISOString()},...p.history].slice(0,1000)};
    const nextWorkspace={...workspace,projects:workspace.projects.map(x=>x.id===p.id?changed:x)};
    try{
      const response=await workspaceRequest({method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({workspace:nextWorkspace,version:version.current})});
      const result=await response.json() as {version:number;workspace?:Workspace;error?:string};
      if(!response.ok)throw new Error(result.error||"Changes could not be saved.");
      setMessage("Changes saved");return true;
    }catch(e:any){setError(e.message);return false;}finally{setSaving(false);}
  }
  async function saveRecord(row:Row){
    if(!drawer)return;
    if(drawer.kind==="project"){
      if(await saveProject({...p,...row} as Project,"Project details updated"))setDrawer(null);
      return;
    }
    const key=drawer.kind as EditableRegister;
    const rows=p[key]??[];
    if(!drawer.isNew&&!rows.some(record=>record.id===row.id&&JSON.stringify(record)===JSON.stringify(drawer.row))){
      setError("This record changed. Reopen it before saving.");
      return;
    }
    if(key==="sitePeople"&&row.manager&&!validManager(rows,row)){
      setError("Select a manager outside this person's reporting line.");
      return;
    }
    const updated=drawer.isNew?[...rows,row]:rows.map(r=>r.id===row.id?row:r);
    if(await saveProject({...p,[key]:updated},`${row.name} updated`))setDrawer(null);
  }
  async function removeRecord(){
    if(!drawer)return;
    const key=drawer.kind as EditableRegister;
    const rows=p[key]??[];
    if(!rows.some(record=>record.id===drawer.row.id&&JSON.stringify(record)===JSON.stringify(drawer.row))){
      setError("This record changed. Reopen it before deleting.");
      return;
    }
    const remaining=rows.filter(record=>record.id!==drawer.row.id).map(record=>
      key==="sitePeople"&&record.manager===drawer.row.id?{...record,manager:""}:record
    );
    if(await saveProject({...p,[key]:remaining},`${drawer.row.name} removed`))setDrawer(null);
  }
  function edit(kind:string,row:Row){if(!canEdit)return;setError("");setDrawer({kind,row});}
  function add(kind:string,initial?:Partial<Row>){if(!canEdit)return;setError("");setDrawer({kind,row:{...defaultRow(kind,p),...initial} as Row,isNew:true});}

  function openRow(section:RegisterSection,row?:Row){if(!canEdit)return;setDetail(null);setRowEditor({section,row:row||{...emptyRegisterRow(section,`${section==="design"?"DWG":"MAT"}-${crypto.randomUUID()}`),trade:p.trades[0]||""},isNew:!row});}

  return <div className={`app project-app ${mobileNav?"nav-open":""}`}>
    <aside className="sidebar">
      <div className="brand"><span className="brand-mark">u</span><span>Project Control</span></div>
      <Link className="back-to-projects" href="/"><ArrowLeft size={15}/>All projects</Link>
      <div className="project-name"><span>{p.name}</span><small>{p.code}{p.location?` · ${p.location}`:p.type!=="Other"?` · ${p.type}`:""}</small></div>
      <nav>{navigation.map(n=><React.Fragment key={n.id}>{n.id==="costs"&&<div className="nav-divider"/>}<button aria-current={activeNav===n.id?"page":undefined} className={activeNav===n.id?"selected":""} onClick={()=>go(n.id)}><n.icon size={18} strokeWidth={1.65}/>{n.label}</button></React.Fragment>)}</nav>
      <div className="sidebar-bottom"><button onClick={()=>go("documents")}><Files size={17}/>Project documents</button><button onClick={()=>go("settings")} className={view==="settings"?"selected":""}><Settings2 size={17}/>Project details</button><div className="sidebar-foot">Unique Engineers<small>{p.demo?"Sample project":"Private project"}</small></div></div>
    </aside>
    {mobileNav&&<button className="nav-scrim" aria-label="Close navigation" onClick={()=>setMobileNav(false)}/>}
    <div className={`workspace ${view==="overview"?"overview-workspace":view==="costs"?"costs-workspace":view==="tds"||view==="procurement"?"register-workspace":""}`}>
      <header className="topbar"><button className="menu-button icon-button" aria-label="Open navigation" onClick={()=>setMobileNav(!mobileNav)}><Menu size={20}/></button><span>MEPF <i/> Civil <i/> BMS / ELV</span>{(saving||p.demo)&&<span role={saving?"status":undefined}>{saving?"Saving…":"Sample data"}</span>}</header>
      <main>
        {error&&<div className="error-banner" role="alert"><span>{error}</span><button aria-label="Dismiss error" className="icon-button" onClick={()=>setError("")}><X size={16}/></button></div>}
        <div className="page-heading"><div><p className="eyebrow">{p.name}</p><h1>{titles[view]}</h1></div><div className="project-heading-meta">
          {view==="monthly"&&<nav className="weekly-heading-tabs" aria-label="Weekly Targets views">
            <Link className="btn" href={pagePaths.monthly+"?"+weeklyTargetsQuery} aria-current={!showPlan?"page":undefined}>Targets</Link>
            <Link className="btn" href={pagePaths.monthly+"?"+weeklyPlanQuery} aria-current={showPlan?"page":undefined}>Planned vs. Completed</Link>
          </nav>}
          <span className="reporting-date">Reporting date · {dateLabel(p.asOf)}</span>
        </div></div>


        <ProjectPage key={p.id} p={p} workspaceVersion={version.current} view={view} go={go} openRow={openRow} edit={edit} add={add} saveProject={saveProject} registerFilters={registerFilters} setRegisterFilters={setRegisterFilters} setDetail={setDetail}/>

        <footer><span>{p.name} · {p.code}</span><span>INR · Excluding GST</span></footer>
      </main>
    </div>
    {canEdit&&drawer&&<RecordEditor key={drawer.kind+drawer.row.id} kind={drawer.kind} row={drawer.row} p={p} isNew={drawer.isNew} saving={saving} onClose={()=>setDrawer(null)} onSave={saveRecord} onDelete={removeRecord}/>}
    {canEdit&&rowEditor&&<RowEditor key={rowEditor.section+rowEditor.row.id} {...rowEditor} project={p} onClose={()=>setRowEditor(null)} onSaved={(_result,isNew,id)=>{setRowEditor(null);if(isNew&&view!=="design")setRegisterFilters({...defaultTrackerFilters,search:id});setMessage(isNew?"Row added":"Changes saved");}}/>}
    {detail&&<MaterialDetail row={detail} p={p} initialTab={view==="procurement"?"Procurement":"TDS"} onEdit={section=>openRow(section,detail)} onClose={()=>setDetail(null)}/>}
    {error&&drawer&&<div className="save-error" role="alert">{error}</div>}
    {message&&<div className="toast" role="status"><Check size={15}/>{message}</div>}
  </div>;
}

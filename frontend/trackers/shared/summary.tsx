"use client";
// Summary charts shown above every tracker sheet, in the look of the project TDS page:
// a status ring with its legend, bars per service, and a stage chart. A click filters the sheet.
import {ChevronRight} from "lucide-react";
import type {ReactNode} from "react";
import {colors,tdsColors,stageColors} from "@/lib/chart-palette";

export type ChartStatus={key:string;label:string;color:string};

/** Status colours shared by every tracker (same as the project TDS charts). */
export const STATUS_COLORS:Record<string,string>={
  "Approved":tdsColors["Approved"],"Approved with Comments":tdsColors["Approved with comments"],
  "Under Review":tdsColors["Under review"],"Submitted":"#f2c879","Prepared":"#b7b3d4",
  "Review & Resubmit":tdsColors["Revise & resubmit"],"Under Revision":tdsColors["Revise & resubmit"],
  "Rejected":tdsColors["Rejected"],"For Reference":colors.purple,
  "Not Submitted":tdsColors["Not recorded"],"Pending":tdsColors["Not recorded"],
};
export const chartStatuses=(keys:readonly string[],labels:Record<string,string>={}):ChartStatus[]=>
  keys.map((key,i)=>({key,label:labels[key]??key,color:STATUS_COLORS[key]??stageColors[i%stageColors.length]}));

const pct=(n:number,d:number)=>d?Math.round(n/d*100):0;
const Dot=({color}:{color:string})=><i className="chart-dot" style={{background:color}}/>;

/** "Approval status" card: ring + legend. `done` items make the % in the middle (e.g. approved). */
export function StatusRing<T>({title,subtitle,statuses,items,statusOf,done,doneLabel,active,onPick,onAll,allKey,foot,allLabel="All statuses",hint="Select a status to filter rows",children}:{
  title:string;subtitle:string;statuses:ChartStatus[];items:T[];statusOf:(v:T)=>string;done:(v:T)=>boolean;doneLabel:string;
  active:string;onPick:(key:string)=>void;onAll:()=>void;allKey:string;foot:string;allLabel?:string;hint?:string;
  /** Extra content under the ring, above the footer. */
  children?:ReactNode;
}){
  const total=items.length,doneCount=items.filter(done).length,count=(k:string)=>items.filter(v=>statusOf(v)===k).length;
  let offset=0;
  return <section className="chart-card register-approval">
    <div className="chart-heading"><div><h2>{title}</h2><p>{subtitle}</p></div><button className={`chart-filter-reset ${!active?"active":""}`} onClick={onAll}>{allLabel}</button></div>
    <div className="approval-layout">
      <button className="approval-ring ring-filter" aria-label={`Filter ${doneLabel}: ${doneCount} of ${total}`} aria-pressed={active===allKey} onClick={()=>onPick(allKey)}>
        <svg viewBox="0 0 180 180" aria-hidden="true"><circle cx="90" cy="90" r="70" fill="none" stroke="#f0f3f7" strokeWidth="17"/>
          {statuses.map(s=>{const n=count(s.key),length=total?n/total*100:0,start=offset;offset+=length;
            return length>0?<circle key={s.key} cx="90" cy="90" r="70" fill="none" stroke={s.color} strokeWidth="17" pathLength="100" strokeDasharray={`${Math.max(0,length-(length===100?0:.8))} 100`} strokeDashoffset={-start} transform="rotate(-90 90 90)"><title>{`${s.label}: ${n} of ${total}`}</title></circle>:null;})}
        </svg>
        <span className="ring-label"><strong>{total?`${pct(doneCount,total)}%`:"—"}</strong><span>{doneLabel}</span></span>
      </button>
      <div className="approval-legend">{statuses.map(s=>{const n=count(s.key);return <button key={s.key} className={active===s.key?"chart-filter-active":""} aria-pressed={active===s.key} aria-label={`Filter ${s.label}: ${n}`} onClick={()=>onPick(s.key)}><Dot color={s.color}/><span>{s.label}</span><b>{n}</b><ChevronRight size={12}/></button>;})}</div>
    </div>
    {children}
    <div className="register-chart-foot"><span><b>{doneCount} out of {total}</b> {foot}</span><span>{hint}</span></div>
  </section>;
}

/** "… by service" card: one stacked bar per service, split by status. */
export function ServiceBars<T>({title,subtitle,services,statuses,items,serviceOf,statusOf,done,doneLabel,service,onService,onSegment,onAll,foot,legend=false}:{
  title:string;subtitle:string;services:readonly string[];statuses:ChartStatus[];items:T[];serviceOf:(v:T)=>string;statusOf:(v:T)=>string;
  done:(v:T)=>boolean;doneLabel:string;service:string;onService:(s:string)=>void;onSegment:(service:string,status:string)=>void;onAll:()=>void;foot:string;
  /** Show a colour key under the heading, so each bar segment can be read. */
  legend?:boolean;
}){
  return <section className="chart-card register-trades">
    <div className="chart-heading"><div><h2>{title}</h2><p>{subtitle}</p></div><span className="trade-total-label">{doneLabel} / total</span></div>
    {legend&&<div className="chart-key">{statuses.map(s=><span key={s.key}><Dot color={s.color}/>{s.label}</span>)}</div>}
    <div className="submission-trades">{services.map(svc=>{const list=items.filter(v=>serviceOf(v)===svc);
      if(!list.length)return null;
      return <div key={svc} className={`submission-trade ${service===svc?"selected":service?"dimmed":""}`}>
        <button className="submission-trade-name" title={svc} aria-pressed={service===svc} onClick={()=>onService(svc)}>{svc}</button>
        <div className="submission-stack">{statuses.map(s=>{const n=list.filter(v=>statusOf(v)===s.key).length;
          return n?<button key={s.key} title={`${svc} · ${s.label}: ${n}`} style={{width:`${n/list.length*100}%`,background:s.color}} aria-label={`${svc}, ${s.label}: ${n}`} onClick={()=>onSegment(svc,s.key)}/>:null;})}</div>
        <span>{list.filter(done).length}<em>/{list.length}</em></span>
      </div>;})}</div>
    <div className="register-chart-foot"><span>{foot}</span><button onClick={onAll}>All services<ChevronRight size={12}/></button></div>
  </section>;
}

/** "Stages" card: one bar per stage (each item is in exactly one stage). */
export function StageBars<T>({title,subtitle,stages,items,stageOf,active,onPick,onAll,foot}:{
  title:string;subtitle:string;stages:readonly string[];items:T[];stageOf:(v:T)=>string;active:string;onPick:(s:string)=>void;onAll:()=>void;foot:string;
}){
  const counts=stages.map(s=>items.filter(v=>stageOf(v)===s).length),max=Math.max(1,...counts);
  return <section className="chart-card register-pipeline">
    <div className="chart-heading"><div><h2>{title}</h2><p>{subtitle}</p></div><button className={`chart-filter-reset ${!active?"active":""}`} onClick={onAll}>All stages</button></div>
    <div className="stage-chart">{stages.map((s,i)=><button key={s} className={`stage-chart-row ${active===s?"chart-filter-active":""}`} aria-pressed={active===s} aria-label={`Filter ${s}: ${counts[i]}`} onClick={()=>onPick(s)}>
      <span>{s}</span><div className="stage-track"><i style={{width:`${counts[i]/max*100}%`,background:stageColors[i%stageColors.length]}}/></div><b>{counts[i]}</b></button>)}</div>
    <div className="register-chart-foot"><span>{foot}</span><span>Select a stage to filter rows</span></div>
  </section>;
}

"use client";

import React, {useState} from "react";
import { ArrowUpRight, ChevronRight, FileCheck2, PackageCheck, ShoppingBag, Wallet } from "lucide-react";
import { Project, money, pct, sum, hasOrderValue } from "@/lib/project";
import { overviewData } from "@/lib/overview";

import {tdsProgress} from "@/lib/portfolio";
import TdsProgressSummary from "@/components/shared/tds-progress-summary";
import { colors,stageColors,tradeColor } from "@/lib/chart-palette";

const funnelColors=["#c3cfdf",colors.light,colors.blue,colors.purple,colors.teal];

type Open=(view:"tds"|"procurement"|"costs"|"settings",trade?:string,status?:string,group?:string,budget?:string)=>void;


function Card({title,subtitle,action,children,className=""}:{title:string,subtitle:string,action?:()=>void,children:React.ReactNode,className?:string}){
  return <section className={`chart-card ${className}`}><div className="chart-heading"><div><h2>{title}</h2><p>{subtitle}</p></div>{action&&<button className="chart-open" aria-label={`Open ${title} details`} onClick={action}><ArrowUpRight size={17}/></button>}</div>{children}</section>;
}
function Dot({color}:{color:string}){return <i className="chart-dot" style={{background:color}}/>}

/** Ring + legend status card. Rings start at the right (3 o'clock) and run clockwise. Clicking a legend row shows
 *  that status's share in the ring centre (click again for the overall figure); the arrow / footer link opens the tracker. */
type RingStatus={key:string;label:string;color:string;value:number};
export function StatusCard({title,subtitle,statuses,total,done,doneLabel,foot,onOpen,openLabel="Open tracker",className="",progress}:{title:string;subtitle:string;statuses:RingStatus[];total:number;done:number;doneLabel:string;foot:string;onOpen:(status?:string)=>void;openLabel?:string;className?:string;progress?:number}){
  const [picked,setPicked]=useState<string|null>(null);
  const sel=statuses.find(s=>s.key===picked),shown=sel?sel.value:progress??done;
  let offset=0;
  return <Card title={title} subtitle={subtitle} action={()=>onOpen()} className={`tds-card ring-card ${className}`}>
    <div className="approval-layout"><div className="approval-ring"><svg viewBox="0 0 180 180" aria-hidden="true"><circle cx="90" cy="90" r="70" fill="none" stroke="#f0f3f7" strokeWidth="17"/>{statuses.map(s=>{const length=total?s.value/total*100:0,start=offset;offset+=length;return length>0?<circle key={s.key} className={sel&&sel.key!==s.key?"is-dim":""} cx="90" cy="90" r="70" fill="none" stroke={s.color} strokeWidth="17" pathLength="100" strokeDasharray={`${Math.max(0,length-(length===100?0:0.8))} 100`} strokeDashoffset={-start} transform="rotate(-90 90 90)"><title>{`${s.label}: ${s.value} of ${total}`}</title></circle>:null;})}</svg>
      <div><strong>{total?`${pct(shown,total)}%`:"—"}</strong><span>{sel?sel.label:doneLabel}</span>{total>0&&<span className="ring-outof">{shown} out of {total}</span>}</div></div>
      <div className="approval-legend">{statuses.map(s=><button key={s.key} className={picked===s.key?"is-picked":""} aria-pressed={picked===s.key} title={picked===s.key?"Show overall":`Show ${s.label} share`} onClick={()=>setPicked(picked===s.key?null:s.key)}><Dot color={s.color}/><span>{s.label}</span><b>{s.value}</b></button>)}</div></div>
    <div className="chart-footer"><span>{!total?"No items yet":sel?<>{sel.label}: {pct(sel.value,total)}% · <button className="ring-reset" onClick={()=>setPicked(null)}>Show overall</button></>:`${done} of ${total} ${foot}`}</span><button onClick={()=>onOpen(sel?.key)}>{openLabel}<ChevronRight size={13}/></button></div>
  </Card>;
}

function MetricRing({value,color}:{value:number;color:string}){
  return <svg className="mini-ring" viewBox="0 0 44 44" aria-hidden="true">
    <circle cx="22" cy="22" r="17" fill="none" stroke="#edf1f5" strokeWidth="5"/>
    <circle cx="22" cy="22" r="17" fill="none" stroke={color} strokeWidth="5" strokeLinecap="round" pathLength="100" strokeDasharray={`${value} 100`} transform="rotate(-90 22 22)"/>
  </svg>;
}

export default function Overview({project:p,onOpen,extra}:{project:Project,onOpen:Open,extra?:React.ReactNode}){
  const [group,setGroup]=useState("All materials");
  const a=overviewData(p,group), total=a.items.length;
  const open=(view:"tds"|"procurement",trade="All trades",status="All statuses",workStage=group==="All materials"?"All work stages":group,budget="All budgets")=>onOpen(view,trade,status,workStage,budget);
  const funnelTop=Math.max(1,a.funnel[0].value);
  const tds=tdsProgress(a.tdsItems);
  const rejected=a.tdsItems.filter(row=>row.tds==="Rejected").length;
  const outstanding=tds.submitted-tds.approved-rejected;
  const procurementTotal=a.procurementItems.length;
  const receipts=a.procurementItems.filter(row=>row.delivered!=null||row.stage==="Delivered");
  const partial=receipts.filter(row=>row.stage!=="Delivered"&&Number(row.delivered)>0).length;
  const purchaseOrders=a.procurementItems.filter(row=>(row.stage==="PO sent"||row.stage==="Delivered")&&(row.po||row.trackerProcurement?.orderType==="PO"));
  const pricedOrders=purchaseOrders.filter(hasOrderValue);
  const maxStage=Math.max(1,...a.stages.map(stage=>stage.value));
  return <div className="visual-overview">
    <div className="overview-controls"><span><b>{total}</b> material packages<span className="control-dot">·</span>{p.trades.length} trades</span><div className="scope-switch" aria-label="Material scope">{["All materials","First fix"].map(s=><button key={s} aria-pressed={group===s} className={group===s?"active":""} onClick={()=>setGroup(s)}>{s}</button>)}</div></div>

    <div className="metric-grid ref-project-metrics">
      <div className="metric-card"><button className="metric-label ref-metric-link" type="button" onClick={()=>open("tds")}><FileCheck2 size={17}/>TDS progress<ArrowUpRight size={14}/></button><TdsProgressSummary {...tds} stacked/></div>
      <button className="metric-card" onClick={()=>open("procurement","All trades","Ordered")}><span className="metric-label"><ShoppingBag size={17}/>Orders placed<ArrowUpRight size={14}/></span><div className="metric-value"><strong>{a.ordered}<em> / {procurementTotal}</em></strong><MetricRing value={pct(a.ordered,procurementTotal)} color={colors.purple}/></div><span className="metric-caption"><b>{pct(a.ordered,procurementTotal)}% ordered</b><span>LOI, PO or delivered</span></span></button>
      <button className="metric-card" onClick={()=>open("procurement","All trades","Delivered")}><span className="metric-label"><PackageCheck size={17}/>Material receipts<ArrowUpRight size={14}/></span><div className="metric-value"><strong>{receipts.length?a.delivered:"—"}{receipts.length>0&&<em> / {receipts.length}</em>}</strong><MetricRing value={pct(a.delivered,receipts.length)} color={colors.teal}/></div><span className="metric-caption">{receipts.length?`${partial} partial · ${receipts.length-a.delivered-partial} not received`:"Awaiting delivery records"}<span>Packages with receipt or delivery data</span></span></button>
      <button className="metric-card" onClick={()=>open("procurement","All trades","Recorded purchase orders")}><span className="metric-label"><Wallet size={17}/>PO value<ArrowUpRight size={14}/></span><div className="metric-value"><strong>{pricedOrders.length?money(sum(pricedOrders,"commitment")):"—"}</strong></div><span className="metric-caption">{pricedOrders.length?`${pricedOrders.length} packages with recorded PO values`:"No PO values recorded"}<span>Excluding GST</span></span></button>
    </div>

    <div className="overview-chart-grid ref-project-charts">
      <StatusCard title="TDS progress" subtitle="Submitted and approved, shown separately" total={tds.total} done={tds.approved} progress={tds.submitted} doneLabel="submitted" foot="approved, including comments" openLabel="View submissions"
        statuses={[{key:"All approvals",label:"Approved",value:tds.approved,color:colors.blue},{key:"Submitted, not approved",label:"Submitted, not approved",value:outstanding,color:colors.amber},{key:"Rejected",label:"Rejected",value:rejected,color:"#dc6262"},{key:"Not submitted",label:"Pending",value:tds.total-tds.submitted,color:"#e2e8f0"}]} onOpen={status=>open("tds","All trades",status)}/>
      <Card title="Procurement stages" subtitle="Where each material package stands" action={()=>open("procurement")} className="procurement-card">
        <div className="stage-chart">{a.stages.map((stage,index)=><button className="stage-chart-row" key={stage.name} onClick={()=>open("procurement","All trades",stage.name)} aria-label={`${stage.name}: ${stage.value} packages`}><span>{stage.name}</span><div className="stage-track"><i style={{width:`${stage.value/maxStage*100}%`,background:stageColors[index]}}/></div><b>{stage.value}</b></button>)}</div>
        <div className="chart-footer"><span>Each package appears in one stage</span><button onClick={()=>open("procurement")}>View procurement<ChevronRight size={13}/></button></div>
      </Card>

      {extra}

      <Card title="Approval to delivery" subtitle="How far material packages have moved, end to end" action={()=>open("procurement")} className="funnel-card">
        <div className="funnel-chart">{a.funnel.map((f,i)=><div className="funnel-row" key={f.name}>
          <span>{f.name}</span><div className="funnel-track"><i style={{width:`${f.value/funnelTop*100}%`,background:funnelColors[i]}}/></div>
          <b>{f.value}</b><em>{i?`${pct(f.value,funnelTop)}%`:""}</em></div>)}</div>
        <div className="chart-footer"><span>{pct(a.funnel[3].value,funnelTop)}% ordered · {pct(a.funnel[4].value,funnelTop)}% delivered</span><button onClick={()=>open("procurement")}>View procurement<ChevronRight size={13}/></button></div>
      </Card>

      <Card title="Progress by trade" subtitle="TDS approved and orders placed, per trade" action={()=>open("tds")} className="trade-chart-card trade-compact-card">
        <div className="trade-compact">
          <div className="trade-compact-head"><span>Trade</span><span>TDS approved</span><span>Orders placed</span></div>
          {a.byTrade.filter(t=>t.total>0).map(t=><div className="trade-compact-row" key={t.name}>
            <button className="trade-name" onClick={()=>open("tds",t.name)}><Dot color={tradeColor(t.name)}/>{t.name}</button>
            {[{n:t.approved,label:"TDS approved",view:"tds" as const,status:"All approvals",color:colors.blue},{n:t.ordered,label:"Ordered",view:"procurement" as const,status:"Ordered",color:colors.purple}].map(x=>
              <button key={x.label} className="trade-compact-bar" aria-label={`${t.name}: ${x.n} of ${t.total} ${x.label}`} title={`${t.name}: ${x.n} of ${t.total} ${x.label}`} onClick={()=>open(x.view,t.name,x.status)}>
                <span className="trade-track"><i style={{width:`${pct(x.n,t.total)}%`,background:x.color}}/></span><span className="trade-ratio">{x.n}<em>/{t.total}</em></span></button>)}
          </div>)}
        </div>
        <p className="chart-note">Approval includes comments. Orders include LOI, PO and delivered packages.</p>
      </Card>
    </div>
  </div>;
}
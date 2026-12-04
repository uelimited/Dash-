"use client";

import React, {useState} from "react";
import { AlertTriangle, ArrowUpRight, Building2, ChevronRight, Clock3, FileCheck2, FileX2, Receipt, ShoppingBag, Timer } from "lucide-react";
import { Project, money, pct, sum, gstRate, contractWithGst, marginRate, purchaseBudget } from "@/lib/project";
import { overviewData, REPLY_DAYS } from "@/lib/overview";

import { colors,tdsColors,tradeColor } from "@/lib/chart-palette";

const tdsLabel=(name:string)=>name==="Not started"?"Pending":name;
export const pipelineColors:Record<string,string>={"Make finalised":"#6fb7d6","Pending":"#dce2ea","RFQ sent":"#a8c7f5","Comparison":"#95a8eb","LOI sent":"#b4a2ed","PO sent":"#8b72e8","Delivered":colors.teal};
const funnelColors=["#c3cfdf",colors.light,colors.blue,colors.purple,colors.teal];

type Open=(view:"tds"|"procurement"|"costs"|"settings",trade?:string,status?:string,group?:string,budget?:string)=>void;


function Card({title,subtitle,action,children,className=""}:{title:string,subtitle:string,action?:()=>void,children:React.ReactNode,className?:string}){
  return <section className={`chart-card ${className}`}><div className="chart-heading"><div><h2>{title}</h2><p>{subtitle}</p></div>{action&&<button className="chart-open" aria-label={`Open ${title} details`} onClick={action}><ArrowUpRight size={17}/></button>}</div>{children}</section>;
}
function Dot({color}:{color:string}){return <i className="chart-dot" style={{background:color}}/>}

/** Ring + legend status card. Rings start at the right (3 o'clock) and run clockwise. Clicking a legend row shows
 *  that status's share in the ring centre (click again for the overall figure); the arrow / footer link opens the tracker. */
type RingStatus={key:string;label:string;color:string;value:number};
export function StatusCard({title,subtitle,statuses,total,done,doneLabel,foot,onOpen,openLabel="Open tracker",className=""}:{title:string;subtitle:string;statuses:RingStatus[];total:number;done:number;doneLabel:string;foot:string;onOpen:(status?:string)=>void;openLabel?:string;className?:string}){
  const [picked,setPicked]=useState<string|null>(null);
  const sel=statuses.find(s=>s.key===picked),shown=sel?sel.value:done;
  let offset=0;
  return <Card title={title} subtitle={subtitle} action={()=>onOpen()} className={`tds-card ring-card ${className}`}>
    <div className="approval-layout"><div className="approval-ring"><svg viewBox="0 0 180 180" aria-hidden="true"><circle cx="90" cy="90" r="70" fill="none" stroke="#f0f3f7" strokeWidth="17"/>{statuses.map(s=>{const length=total?s.value/total*100:0,start=offset;offset+=length;return length>0?<circle key={s.key} className={sel&&sel.key!==s.key?"is-dim":""} cx="90" cy="90" r="70" fill="none" stroke={s.color} strokeWidth="17" pathLength="100" strokeDasharray={`${Math.max(0,length-(length===100?0:0.8))} 100`} strokeDashoffset={-start} transform="rotate(-90 90 90)"><title>{`${s.label}: ${s.value} of ${total}`}</title></circle>:null;})}</svg>
      <div><strong>{total?`${pct(shown,total)}%`:"—"}</strong><span>{sel?sel.label:doneLabel}</span>{total>0&&<span className="ring-outof">{shown} out of {total}</span>}</div></div>
      <div className="approval-legend">{statuses.map(s=><button key={s.key} className={picked===s.key?"is-picked":""} aria-pressed={picked===s.key} title={picked===s.key?"Show overall":`Show ${s.label} share`} onClick={()=>setPicked(picked===s.key?null:s.key)}><Dot color={s.color}/><span>{s.label}</span><b>{s.value}</b></button>)}</div></div>
    <div className="chart-footer"><span>{!total?"No items yet":sel?<>{sel.label}: {pct(sel.value,total)}% · <button className="ring-reset" onClick={()=>setPicked(null)}>Show overall</button></>:`${done} of ${total} ${foot}`}</span><button onClick={()=>onOpen(sel?.key)}>{openLabel}<ChevronRight size={13}/></button></div>
  </Card>;
}

export default function Overview({project:p,onOpen,extra}:{project:Project,onOpen:Open,extra?:React.ReactNode}){
  const [group,setGroup]=useState("All materials");
  const a=overviewData(p,group), total=a.items.length;
  const open=(view:"tds"|"procurement",trade="All trades",status="All statuses",workStage=group==="All materials"?"All work stages":group,budget="All budgets")=>onOpen(view,trade,status,workStage,budget);
  const att=a.attention,funnelTop=Math.max(1,a.funnel[0].value);
  // Purchase = order value of every ordered package (register commitment / procurement tracker order value); billing = bills raised.
  const billed=sum(p.bills,"billed");
  const alerts=[
    {Icon:Clock3,label:"TDS submissions overdue",value:att.tdsOverdue,note:"Target date passed, not submitted",tone:"#ce6473",go:()=>open("tds","All trades","Not started")},
    {Icon:Timer,label:`Awaiting reply > ${REPLY_DAYS} days`,value:att.awaitingReply,note:"Under review with the consultant",tone:colors.amber,go:()=>open("tds","All trades","Under review")},
    {Icon:FileX2,label:"Rejected / to resubmit",value:att.toResubmit,note:"TDS needs a new revision",tone:colors.coral,go:()=>open("tds","All trades","Rejected")},
    {Icon:FileCheck2,label:"Approved, not ordered",value:att.approvedNotOrdered,note:"Ready for LOI / PO",tone:colors.blue,go:()=>open("procurement","All trades","Make finalised")},
    {Icon:AlertTriangle,label:"Orders past target",value:att.ordersLate,note:"PO target or required-by date passed",tone:"#ce6473",go:()=>open("procurement")},
  ];
  return <div className="visual-overview">
    <div className="overview-controls"><span><b>{total}</b> material packages<span className="control-dot">·</span>{p.trades.length} trades</span><div className="scope-switch" aria-label="Material scope">{["All materials","First fix"].map(s=><button key={s} aria-pressed={group===s} className={group===s?"active":""} onClick={()=>setGroup(s)}>{s}</button>)}</div></div>

    <div className="metric-grid cost-metrics">{[
      {label:"Total project cost",value:contractWithGst(p),caption:p.contract?gstRate(p)?`Contract value incl. ${gstRate(p)}% GST`:"Contract value · GST not applicable (0%)":"Set the contract value in project details",icon:Building2,color:colors.blue,action:()=>onOpen("settings")},
      {label:"Total purchase cost",value:purchaseBudget(p),caption:`${100-marginRate(p)}% of project cost · ${marginRate(p)}% margin kept`,icon:ShoppingBag,color:colors.purple,action:()=>onOpen("settings")},
      {label:"Total billing",value:billed,caption:`${pct(billed,contractWithGst(p))}% of project cost · ${p.bills.length} bills raised`,icon:Receipt,color:colors.teal,action:()=>onOpen("costs")}
    ].map(m=><button key={m.label} className="metric-card" style={{"--metric-color":m.color} as React.CSSProperties} onClick={m.action}><span className="metric-label"><m.icon size={15}/>{m.label}<ArrowUpRight size={14}/></span><div className="metric-value"><strong className="money-metric" title={money(m.value,true)}>{money(m.value)}</strong></div><span className="metric-caption">{m.caption}</span></button>)}</div>

    <div className="overview-chart-grid">
      <StatusCard title="TDS status" subtitle="Current approval position · select a status to see its share" total={total} done={a.approved} doneLabel="approved" foot="approved, including comments" openLabel="View submissions"
        statuses={a.tds.map(({name,value})=>({key:name,label:tdsLabel(name),color:tdsColors[name],value}))} onOpen={status=>status?open("tds","All trades",status):open("tds")}/>

      <StatusCard title="Procurement stages" subtitle="Where each material package stands · select a stage to see its share" total={total} done={a.ordered} doneLabel="ordered" foot="ordered (LOI, PO or delivered)" openLabel="View procurement" className="procurement-card"
        statuses={a.pipeline.map(({name,value})=>({key:name,label:name,color:pipelineColors[name],value}))} onOpen={status=>status?open("procurement","All trades",status):open("procurement")}/>

      {extra}

      <Card title="Needs attention" subtitle={`Items that need a decision or follow-up · as of ${a.asOf}`} className="attention-card">
        <div className="attention-grid">{alerts.map(x=><button key={x.label} className={`attention-tile ${x.value?"":"is-clear"}`} onClick={x.go} style={{"--tone":x.tone} as React.CSSProperties}>
          <span className="attention-label"><x.Icon size={14}/>{x.label}</span><strong>{x.value}</strong><span className="attention-note">{x.value?x.note:"All clear"}</span></button>)}</div>
      </Card>

      <Card title="Approval to delivery" subtitle="How far material packages have moved, end to end" action={()=>open("procurement")} className="funnel-card">
        <div className="funnel-chart">{a.funnel.map((f,i)=><div className="funnel-row" key={f.name}>
          <span>{f.name}</span><div className="funnel-track"><i style={{width:`${f.value/funnelTop*100}%`,background:funnelColors[i]}}/></div>
          <b>{f.value}</b><em>{i?`${pct(f.value,funnelTop)}%`:""}</em></div>)}</div>
        <div className="chart-footer"><span>{pct(a.funnel[3].value,funnelTop)}% ordered · {pct(a.funnel[4].value,funnelTop)}% delivered</span><button onClick={()=>open("procurement")}>View procurement<ChevronRight size={13}/></button></div>
      </Card>

      {a.fixes.length>0&&<Card title="Readiness by fix" subtitle="Approved, ordered and delivered, per installation stage" action={()=>open("tds")} className="fix-card">
        <div className="fix-chart">
          <div className="fix-head"><span/><span>TDS approved</span><span>Ordered</span><span>Delivered</span></div>
          {a.fixes.map(f=><div className="fix-row" key={f.name}><b>{f.name}<em>{f.total}</em></b>
            {[{n:f.approved,c:colors.blue},{n:f.ordered,c:colors.purple},{n:f.delivered,c:colors.teal}].map((x,i)=><span key={i} className="fix-cell" title={`${f.name}: ${x.n} of ${f.total}`}>
              <span className="fix-track"><i style={{width:`${pct(x.n,f.total)}%`,background:x.c}}/></span><span>{pct(x.n,f.total)}%</span></span>)}
          </div>)}
        </div>
        <p className="chart-note">First fix gates site work: it should lead the other stages.</p>
      </Card>}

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
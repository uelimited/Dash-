"use client";
// Project overview built from the live trackers (TDS, Procurement, Drawing, WMS). Each card opens its tracker.
import React, {useEffect, useState} from "react";
import {ArrowUpRight, ChevronRight, ClipboardCheck, FileCheck2, PenTool, ShoppingBag} from "lucide-react";
import type {View} from "./pages/types";
import {colors, stageColors} from "@/lib/chart-palette";
import {TDS_SERVICES, NOT_SUBMITTED, latestStatus as tdsLatest, type TdsItem} from "@/trackers/tds/schema";
import {STAGES, stageOf, type ProcItem} from "@/trackers/procurement/schema";
import {LATEST_STATUSES, latestStatus as drawingLatest} from "@/trackers/drawing/schema";
import {WMS_STATUSES} from "@/trackers/wms/schema";
import type {FlatValues} from "@/trackers/shared/flat";

type Loaded<T>=T[]|null|"error";
/** Opens a tracker already filtered: service (or discipline) and/or status / stage. */
export type OpenFilter={service?:string;status?:string};
function useTracker<T>(api:string,projectId:string):Loaded<T>{
  const [items,setItems]=useState<Loaded<T>>(null);
  useEffect(()=>{
    let active=true;setItems(null);
    fetch(`${api}?project=${encodeURIComponent(projectId)}`,{cache:"no-store",credentials:"same-origin"})
      .then(async r=>{if(!r.ok)throw new Error();const d=await r.json();if(active)setItems(d.items);})
      .catch(()=>{if(active)setItems("error");});
    return()=>{active=false;};
  },[api,projectId]);
  return items;
}
// Drawing / WMS rows carry their values at the top level.
const flat=(i:any):FlatValues=>i;

const pct=(n:number,total:number)=>total?Math.round(n/total*100):0;
const tdsTone:Record<string,string>={"Approved":colors.blue,"Approved with Comments":colors.light,"Under Review":colors.amber,"Review & Resubmit":colors.coral,"Rejected":"#ce6473","Pending":colors.gray};
const drawingTone:Record<string,string>={...tdsTone,"For Reference":"#b7b3d4"};
const wmsTone:Record<string,string>={"Pending":colors.gray,"Under Review":colors.amber,"Approved":colors.teal,"Approved with Comments":colors.light,"Review & Resubmit":colors.coral,"Rejected":"#ce6473"};

function MiniRing({value,color}:{value:number;color:string}){
  return <svg className="mini-ring" viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="17" fill="none" stroke="#eef1f6" strokeWidth="5"/><circle cx="22" cy="22" r="17" fill="none" stroke={color} strokeWidth="5" strokeLinecap="round" pathLength="100" strokeDasharray={`${value} 100`} transform="rotate(-90 22 22)"/></svg>;
}
function Metric({Icon,label,done,total,color,caption,onOpen}:{Icon:typeof FileCheck2;label:string;done:number|null;total:number;color:string;caption:string;onOpen:()=>void}){
  return <button className="metric-card" onClick={onOpen}>
    <span className="metric-label"><Icon size={15}/>{label}<ArrowUpRight size={14}/></span>
    <div className="metric-value"><strong>{done??"—"}{done!==null&&<em> / {total}</em>}</strong><MiniRing value={done===null?0:pct(done,total)} color={color}/></div>
    <span className="metric-caption"><b>{done===null?"—":`${pct(done,total)}%`}</b> {caption}</span>
  </button>;
}
function Card({title,subtitle,onOpen,linkText,footer,className="",children}:{title:string;subtitle:string;onOpen:()=>void;linkText:string;footer:string;className?:string;children:React.ReactNode}){
  return <section className={`chart-card ${className}`}>
    <div className="chart-heading"><div><h2>{title}</h2><p>{subtitle}</p></div><button className="chart-open" aria-label={`Open ${title}`} onClick={onOpen}><ArrowUpRight size={17}/></button></div>
    {children}
    <div className="chart-footer"><span>{footer}</span><button onClick={onOpen}>{linkText}<ChevronRight size={13}/></button></div>
  </section>;
}
function State({items,noun}:{items:Loaded<unknown>;noun:string}){
  return <p className="tov-state">{items==="error"?`The ${noun} tracker could not be loaded.`:items===null?"Loading…":`No ${noun} items yet.`}</p>;
}
function Bars({rows,onOpen}:{rows:{name:string;value:number;color:string}[];onOpen:(name:string)=>void}){
  const max=Math.max(1,...rows.map(r=>r.value));
  return <div className="stage-chart tov-bars">{rows.map(r=><button className="stage-chart-row" key={r.name} onClick={()=>onOpen(r.name)} aria-label={`Show ${r.name}: ${r.value}`} title={`Show ${r.name}`}>
    <span>{r.name}</span><div className="stage-track"><i style={{width:`${r.value/max*100}%`,background:r.color}}/></div><b>{r.value}</b></button>)}</div>;
}

export default function TrackerOverview({projectId,go}:{projectId:string;go:(view:View,filter?:OpenFilter)=>void}){
  const tds=useTracker<TdsItem>("/api/trackers/tds",projectId);
  const proc=useTracker<ProcItem>("/api/trackers/procurement",projectId);
  const drawing=useTracker<any>("/api/trackers/drawing",projectId);
  const wms=useTracker<any>("/api/trackers/wms",projectId);
  const list=<T,>(x:Loaded<T>)=>Array.isArray(x)?x:[];

  // TDS
  const tdsItems=list(tds),tdsStatus=tdsItems.map(i=>tdsLatest(i)??NOT_SUBMITTED);
  const tdsRows=Object.keys(tdsTone).map(name=>({name,value:tdsStatus.filter(s=>s===name).length,color:tdsTone[name]}));
  const tdsApproved=tdsStatus.filter(s=>s==="Approved"||s==="Approved with Comments").length;
  // Procurement
  const procItems=list(proc),stages=procItems.map(stageOf);
  const stageRows=STAGES.map((name,i)=>({name,value:stages.filter(s=>s===name).length,color:stageColors[i]}));
  const ordered=procItems.filter(i=>i.poDate).length;
  // Drawing
  const drawingItems=list(drawing).map(flat),drawingStatus=drawingItems.map(drawingLatest);
  const drawingRows=LATEST_STATUSES.map(name=>({name,value:drawingStatus.filter(s=>s===name).length,color:drawingTone[name]??colors.gray}));
  const drawingApproved=drawingStatus.filter(s=>s==="Approved"||s==="Approved with Comments").length;
  // WMS
  const wmsItems=list(wms).map(flat);
  const wmsRows=WMS_STATUSES.map(name=>({name,value:wmsItems.filter(v=>v.status===name).length,color:wmsTone[name]}));
  const wmsApproved=wmsItems.filter(v=>v.status==="Approved"||v.status==="Approved with Comments").length;
  // TDS approval and orders, per service (TDS and Procurement share the same materials)
  const services=TDS_SERVICES.map(name=>{
    const t=tdsItems.filter(i=>i.service===name),p=procItems.filter(i=>i.service===name);
    return {name,total:t.length,approved:t.filter(i=>{const s=tdsLatest(i);return s==="Approved"||s==="Approved with Comments";}).length,orders:p.filter(i=>i.poDate).length,ordersTotal:p.length};
  }).filter(s=>s.total||s.ordersTotal);

  const has=(x:Loaded<unknown>)=>Array.isArray(x)&&x.length>0;
  let offset=0;
  return <div className="visual-overview tracker-overview">
    <div className="metric-grid tov-metrics">
      <Metric Icon={FileCheck2} label="TDS approved" done={has(tds)?tdsApproved:null} total={tdsItems.length} color={colors.blue} caption="approved, including comments" onOpen={()=>go("trackersTds")}/>
      <Metric Icon={ShoppingBag} label="Orders placed" done={has(proc)?ordered:null} total={procItems.length} color={colors.purple} caption="PO / LOI issued" onOpen={()=>go("trackersProcurement")}/>
      <Metric Icon={PenTool} label="Drawings approved" done={has(drawing)?drawingApproved:null} total={drawingItems.length} color={colors.teal} caption="approved, including comments" onOpen={()=>go("trackersDrawing")}/>
      <Metric Icon={ClipboardCheck} label="WMS approved" done={has(wms)?wmsApproved:null} total={wmsItems.length} color={colors.amber} caption="method statements approved" onOpen={()=>go("trackersWms")}/>
    </div>

    <div className="overview-chart-grid">
      <Card title="TDS status" subtitle="Latest status of each material submittal" onOpen={()=>go("trackersTds")} linkText="Open TDS tracker" footer={has(tds)?`${tdsItems.length-tdsApproved} not yet approved`:""} className="tds-card">
        {has(tds)?<div className="approval-layout"><div className="approval-ring"><svg viewBox="0 0 180 180" aria-hidden="true"><circle cx="90" cy="90" r="70" fill="none" stroke="#f0f3f7" strokeWidth="17"/>
          {tdsRows.map(r=>{const length=r.value/tdsItems.length*100,start=offset;offset+=length;return length>0?<circle key={r.name} cx="90" cy="90" r="70" fill="none" stroke={r.color} strokeWidth="17" pathLength="100" strokeDasharray={`${Math.max(0,length-(length===100?0:0.8))} 100`} strokeDashoffset={-start} transform="rotate(-90 90 90)"><title>{`${r.name}: ${r.value} of ${tdsItems.length}`}</title></circle>:null;})}
          </svg><div><strong>{pct(tdsApproved,tdsItems.length)}%</strong><span>approved</span></div></div>
          <div className="approval-legend">{tdsRows.map(r=><button key={r.name} onClick={()=>go("trackersTds",{status:r.name})} title={`Show ${r.name}`}><i className="chart-dot" style={{background:r.color}}/><span>{r.name==="Approved with Comments"?"With comments":r.name}</span><b>{r.value}</b><ChevronRight size={12}/></button>)}</div></div>
          :<State items={tds} noun="TDS"/>}
      </Card>

      <Card title="Procurement stages" subtitle="Where each material package stands" onOpen={()=>go("trackersProcurement")} linkText="Open procurement tracker" footer="Each package appears in one stage" className="procurement-card">
        {has(proc)?<Bars rows={stageRows} onOpen={status=>go("trackersProcurement",{status})}/>:<State items={proc} noun="procurement"/>}
      </Card>

      <Card title="Drawing status" subtitle="Latest submission status of each shop drawing" onOpen={()=>go("trackersDrawing")} linkText="Open drawing tracker" footer={has(drawing)?`${drawingItems.length} drawings`:""}>
        {has(drawing)?<Bars rows={drawingRows} onOpen={status=>go("trackersDrawing",{status})}/>:<State items={drawing} noun="drawing"/>}
      </Card>

      <Card title="WMS status" subtitle="Where each work method statement stands" onOpen={()=>go("trackersWms")} linkText="Open WMS tracker" footer={has(wms)?`${wmsItems.length} method statements`:""}>
        {has(wms)?<Bars rows={wmsRows} onOpen={status=>go("trackersWms",{status})}/>:<State items={wms} noun="WMS"/>}
      </Card>

      {services.length>0&&<Card title="Progress by service" subtitle="TDS approved and orders placed, per service" onOpen={()=>go("trackersTds")} linkText="Open TDS tracker" footer="Approval includes comments. Orders are PO / LOI issued." className="tov-wide">
        <div className="tov-services">
          <div className="tov-service-head"><span>Service</span><span>TDS approved</span><span>Orders placed</span></div>
          {services.map(s=><div className="tov-service" key={s.name}>
            <b>{s.name}</b>
            {[{n:s.approved,of:s.total,color:colors.blue,view:"trackersTds" as const},{n:s.orders,of:s.ordersTotal,color:colors.purple,view:"trackersProcurement" as const}].map((x,i)=>
              <button key={i} onClick={()=>go(x.view,{service:s.name})} title={`Show ${s.name} in the ${x.view==="trackersTds"?"TDS":"procurement"} tracker`} aria-label={`${s.name}: ${x.n} of ${x.of}`}>
                <span className="tov-track"><i style={{width:`${pct(x.n,x.of)}%`,background:x.color}}/></span><span className="tov-ratio">{x.n}<em>/{x.of}</em></span></button>)}
          </div>)}
        </div>
      </Card>}
    </div>
  </div>;
}

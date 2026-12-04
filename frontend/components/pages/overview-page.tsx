"use client";
import {useAuth} from "@/components/auth-provider";
import React,{useEffect,useState} from "react";
import {Plus} from "lucide-react";
import type {Row} from "@/lib/project";
import {trackerRows} from "@/lib/tracker-overview-rows";
import type {FlatValues} from "@/trackers/shared/flat";
import type {FlatConfig} from "@/trackers/shared/flat-tracker";
import {DRAWING_CONFIG} from "@/trackers/drawing/drawing-tracker";
import {WMS_CONFIG} from "@/trackers/wms/wms-tracker";
import type {PageProps,View} from "./types";
import Overview,{StatusCard} from "../overview";

type Loaded={rows:Row[];drawing:FlatValues[];wms:FlatValues[]};
const empty={items:[]};

/**
 * Project overview. The charts read the trackers: TDS (approvals), Procurement (orders, deliveries), Drawing and WMS.
 * A project with no TDS tracker items yet keeps its older TDS / procurement registers for the TDS and procurement charts.
 * Every click opens the matching tracker.
 */
export default function OverviewPage({p,openRow,go}:PageProps){
  const {canEdit}=useAuth();
  const [data,setData]=useState<Loaded|null>(null);
  useEffect(()=>{
    let live=true;
    const get=(name:string)=>fetch(`/api/trackers/${name}?project=${encodeURIComponent(p.id)}`,{cache:"no-store",credentials:"same-origin"}).then(r=>r.ok?r.json():empty).catch(()=>empty);
    Promise.all(["tds","procurement","drawing","wms"].map(get)).then(([tds,proc,drawing,wms])=>{
      if(live)setData({rows:trackerRows(tds.items??[],proc.items??[]),drawing:drawing.items??[],wms:wms.items??[]});
    });
    return()=>{live=false;};
  },[p.id]);
  if(!data)return <p className="tdt-muted">Loading overview…</p>;
  const fromTrackers=data.rows.length>0;
  const project=fromTrackers?{...p,items:data.rows,trades:[...new Set(data.rows.map(r=>r.trade))]}:p;
  const open=(view:"tds"|"procurement"|"costs"|"settings",trade?:string,status?:string,workStage?:string,budget?:string)=>
    fromTrackers?go(view==="tds"?"trackersTds":view==="procurement"?"trackersProcurement":view,trade,status,workStage,budget):go(view,trade,status,workStage,budget);
  const card=(title:string,config:FlatConfig,items:FlatValues[],view:View)=>{
    const c=config.chart;
    return <StatusCard title={title} subtitle={`${items.length} ${config.noun}s · current status`} total={items.length} done={items.filter(c.done).length}
      doneLabel={c.doneLabel} foot={c.doneFoot}
      statuses={c.statuses.map(s=>({...s,value:items.filter(v=>c.statusOf(v)===s.key).length}))}
      onOpen={status=>go(view,"All trades",status??"All statuses")}/>;
  };
  return (<>{canEdit&&!p.items.length&&!fromTrackers&&!p.demo&&<div className="project-start"><div><h2>Add the first project records</h2><p>Share the latest TDS or procurement Excel in chat, or add a material here.</p></div><button className="btn primary" onClick={()=>openRow("tds")}><Plus size={14}/>Add material</button></div>}
    <Overview project={project} onOpen={open} extra={<>
      {card("Drawing status",DRAWING_CONFIG,data.drawing,"trackersDrawing")}
      {card("WMS status",WMS_CONFIG,data.wms,"trackersWms")}
    </>}/></>);
}

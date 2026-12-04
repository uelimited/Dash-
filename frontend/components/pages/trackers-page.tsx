"use client";
import {useEffect,useState,type ReactNode} from "react";
import {Files,PenTool,ClipboardCheck,ShoppingCart,ArrowRight} from "lucide-react";
import type {PageProps,View} from "./types";
import {countItems,type TdsPayload} from "@/trackers/tds/schema";
import {countItems as countProcurement,type ProcPayload} from "@/trackers/procurement/schema";
import {countDrawings} from "@/trackers/drawing/schema";
import {countWms} from "@/trackers/wms/schema";
import {today} from "@/trackers/shared/sheet-ui";
import "@/trackers/trackers.css";

/** Loads one tracker's items for the hub card; null while loading, "error" if unavailable. */
function useTrackerStats<T>(api:string,projectId:string,summarise:(data:any)=>T){
  const [stats,setStats]=useState<T|null|"error">(null);
  useEffect(()=>{
    let active=true;
    fetch(`${api}?project=${encodeURIComponent(projectId)}`,{cache:"no-store",credentials:"same-origin"})
      .then(async r=>{if(!r.ok)throw new Error();const data=await r.json();if(active)setStats(summarise(data));})
      .catch(()=>{if(active)setStats("error");});
    return()=>{active=false;};
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[api,projectId]);
  return stats;
}

function TrackerCard({kind,title,text,Icon,stats,onOpen}:{kind:string;title:string;text:string;Icon:typeof Files;stats:ReactNode|null|"error";onOpen:()=>void}){
  return <button className={`trk-card ${kind}`} onClick={onOpen}>
    <span className="trk-icon"><Icon size={20}/></span>
    <span className="trk-body">
      <strong>{title}</strong>
      <span>{text}</span>
      <span className="trk-stats">{stats==="error"?"Counts unavailable":stats??"Loading…"}</span>
    </span>
    <span className="trk-open">Open<ArrowRight size={14}/></span>
  </button>;
}

// Trackers hub: one card per tracker.
export default function TrackersPage({p,go}:PageProps){
  const tds=useTrackerStats("/api/trackers/tds",p.id,(d:TdsPayload)=>countItems(d.items));
  const proc=useTrackerStats("/api/trackers/procurement",p.id,(d:ProcPayload)=>countProcurement(d.items,today()));
  const drawing=useTrackerStats("/api/trackers/drawing",p.id,(d:{items:any[]})=>countDrawings(d.items,today()));
  const wms=useTrackerStats("/api/trackers/wms",p.id,(d:{items:any[]})=>countWms(d.items,today()));
  const open=(view:View)=>()=>go(view);

  return <div className="trk-hub">
    <TrackerCard kind="tds" title="TDS" Icon={Files} onOpen={open("trackersTds")}
      text="Material approval submittals (MAS): makes, revisions, target and submission dates."
      stats={tds&&tds!=="error"?<><b>{tds.total}</b> items<i/><b>{tds.submitted}</b> submitted<i/><b>{tds.byStatus["Approved"]+tds.byStatus["Approved with Comments"]}</b> approved</>:tds}/>
    <TrackerCard kind="procurement" title="Procurement" Icon={ShoppingCart} onOpen={open("trackersProcurement")}
      text="RFQ, comparison, PO / LOI, site indent, manufacturing clearance and lot-wise deliveries."
      stats={proc&&proc!=="error"?<><b>{proc.total}</b> items<i/><b>{proc.ordered}</b> PO / LOI placed<i/><b>{proc.byStage["Fully Delivered"]}</b> fully delivered</>:proc}/>
    <TrackerCard kind="drawing" title="Drawing" Icon={PenTool} onOpen={open("trackersDrawing")}
      text="Shop drawings: GFC received, LOD conversion, submissions R0–R3, issue to site and as-built."
      stats={drawing&&drawing!=="error"?<><b>{drawing.total}</b> drawings<i/><b>{drawing.submitted}</b> submitted<i/><b>{drawing.approved}</b> approved</>:drawing}/>
    <TrackerCard kind="wms" title="WMS" Icon={ClipboardCheck} onOpen={open("trackersWms")}
      text="Work method statements: status, priority, target and submission dates, consultant review."
      stats={wms&&wms!=="error"?<><b>{wms.total}</b> statements<i/><b>{wms.submitted}</b> submitted<i/><b>{wms.approved}</b> approved</>:wms}/>
  </div>;
}

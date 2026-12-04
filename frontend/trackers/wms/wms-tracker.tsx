"use client";
import FlatTracker,{type FlatConfig} from "../shared/flat-tracker";
import {fmtDate,today} from "../shared/sheet-ui";
import type {FlatValues} from "../shared/flat";
import {chartStatuses} from "../shared/summary";
import {WMS_FIELDS,WMS_DISCIPLINES,WMS_STATUSES,WMS_PRIORITIES,emptyWms,wmsSubmitted,wmsOverdue} from "./schema";

const tone=(s:string|null)=>!s||s==="Pending"?"none":s==="Approved"?"ok":s==="Approved with Comments"?"okc":s==="Under Review"?"review":"bad";
const chip=(s:string|null)=>s?<span className={`tdt-status ${tone(s)}`}>{s}</span>:null;
const prioTone:Record<string,string>={P1:"pA",P2:"pB",P3:"pC"};

export const WMS_CONFIG:FlatConfig={
  api:"/api/trackers/wms",noun:"method statement",heading:"Method statements (WMS)",addLabel:"Add method statement",
  empty:{title:"No method statements yet",importCommand:code=>`npm run tracker:wms:import -- "C:\\path\\to\\WMS_Tracker.xlsx" --project "${code}"`},
  fields:WMS_FIELDS,blank:emptyWms,hidden:["critical"],
  lead:{service:"discipline",title:"title",serviceLabel:"Discipline",titleLabel:"Method Statement Title"},
  docOf:v=>String(v.documentNo||v.title||"method statement"),
  columns:[
    {group:"Method statement",label:"Document No.",cls:"tdt-c-doc tdt-mono",key:"documentNo"},
    {group:"Method statement",label:"Priority",key:"priority",show:v=>v.priority?<span className={`tdt-prio ${prioTone[v.priority as string]}`}>{v.priority}</span>:null},
    {group:"Submission",label:"Status",cls:"tdt-c-status",key:"status",show:v=>chip(v.status as string|null)},
    {group:"Submission",label:"Target Date",cls:"prt-c-date",key:"targetDate",show:v=><span className={wmsOverdue(v,today())?"prt-late":""}>{fmtDate(v.targetDate as string|null)}</span>},
    {group:"Submission",label:"Submission Date",cls:"prt-c-date",key:"submissionDate"},
    {group:"Consultant review",label:"Review Status",cls:"tdt-c-status",key:"reviewStatus",show:v=>chip(v.reviewStatus as string|null)},
    {group:"Consultant review",label:"Approved Rev",key:"approvedRev"},
    {group:"Consultant review",label:"Approved Date",cls:"prt-c-date",key:"approvedDate"},
    {group:"Consultant review",label:"Consultant Comments",cls:"tdt-c-comment",key:"consultantComments"},
    {group:"Remarks",label:"Remarks",cls:"tdt-c-comment",key:"remarks"},
  ],
  stats:[
    {label:"Total submitted",tone:"sub",match:wmsSubmitted},
    ...WMS_STATUSES.map(s=>({label:s,tone:s==="Pending"?"not":tone(s),match:(v:FlatValues)=>v.status===s})),
    "gap",
    {label:"Past target date",tone:"bad",match:wmsOverdue},
  ],
  picks:[
    {label:"Discipline",options:WMS_DISCIPLINES,match:(v,x)=>v.discipline===x},
    {label:"Status",options:WMS_STATUSES,match:(v,x)=>v.status===x},
    {label:"Priority",options:WMS_PRIORITIES,match:(v,x)=>v.priority===x},
  ],
  chart:{statusTitle:"WMS status",serviceTitle:"Method statements by discipline",statusPick:"Status",
    statuses:chartStatuses(["Approved","Approved with Comments","Review & Resubmit","Rejected","Under Review","Pending"],{"Approved with Comments":"Approved with comments","Review & Resubmit":"Review & resubmit"}),
    statusOf:v=>String(v.status??"Pending"),done:v=>v.status==="Approved"||v.status==="Approved with Comments",doneLabel:"approved",doneFoot:"approved, including comments"},
  searchHint:"Search document no., title, comments, remarks",
  search:v=>[v.documentNo,v.title,v.consultantComments,v.remarks].join(" "),
  late:wmsOverdue,
  strip:(v,asOf)=><>{chip(v.status as string|null)}{wmsOverdue(v,asOf)&&<span className="prt-late">Past target date</span>}</>,
};

/** WMS (work method statement) tracker for one dashboard project (Trackers → WMS). */
export default function WmsTracker({projectId,onBack}:{projectId:string;onBack?:()=>void}){
  return <FlatTracker config={WMS_CONFIG} projectId={projectId} onBack={onBack}/>;
}

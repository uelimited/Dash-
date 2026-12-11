"use client";
import FlatTracker,{type FlatColumn,type FlatConfig} from "../shared/flat-tracker";
import {fmtDate,today} from "../shared/sheet-ui";
import type {FlatValues} from "../shared/flat";
import {chartStatuses} from "../shared/summary";
import {DRAWING_FIELDS,DRAWING_SERVICES,DRAWING_TYPES,AREAS,LATEST_STATUSES,REVIEW_STATUSES,REFERENCE_ONLY,REVISIONS,emptyDrawing,latestRev,latestStatus,daysWithConsultant,approvedDate,submitted,submissionOverdue} from "./schema";

/** Same colours as the TDS status chips. */
export const reviewTone=(s:string|null)=>!s||s==="Pending"?"none":s==="Approved"?"ok":s==="Approved with Comments"?"okc":s==="Under Review"||s==="Submitted"?"review":s==="For Reference"?"none":"bad";
const chip=(s:string|null)=>s?<span className={`tdt-status ${reviewTone(s)}`}>{s}</span>:null;
/** As-built status: plain text. */
const plain=(s:string|null)=>s||null;

/** Under Review = submitted, consultant has not answered yet (status left empty). */
const UNDER_REVIEW="Under Review",PENDING="Pending";
const SHEET_STATUSES=[PENDING,UNDER_REVIEW,...REVIEW_STATUSES];
/**
 * Which revision the sheet's Submitted Date writes to: the latest one (R0 when nothing is submitted yet).
 * When the latest revision came back "Review & Resubmit" or "Rejected", a new date starts the next revision (R1, R2 …).
 */
const sentBack=(v:FlatValues,n:number)=>v[`r${n}Status`]==="Review & Resubmit"||v[`r${n}Status`]==="Rejected";
const LAST_REV=REVISIONS[REVISIONS.length-1];
const writeRev=(v:FlatValues)=>{
  const n=latestRev(v);
  if(n===null)return 0;
  return sentBack(v,n)&&n<LAST_REV?n+1:n;
};
/**
 * Status picked in the sheet, written to the latest revision.
 * - Pending clears the latest revision's date and status.
 * - Any other status on a drawing not submitted yet marks R0 submitted today (change the date in Submitted Date).
 * - Under Review after "Review & Resubmit" / "Rejected" is a resubmission: the next revision starts today.
 */
const setSheetStatus=(v:FlatValues,s:string|null):FlatValues=>{
  const n=latestRev(v);
  if(!s||s===PENDING)return n===null?v:{...v,[`r${n}Submitted`]:null,[`r${n}Status`]:null};
  const status=s===UNDER_REVIEW?null:s;
  if(n===null)return {...v,r0Submitted:today(),r0Status:status};
  if(s===UNDER_REVIEW&&sentBack(v,n)&&n<LAST_REV)return {...v,[`r${n+1}Submitted`]:today(),[`r${n+1}Status`]:null};
  return {...v,[`r${n}Status`]:status};
};
const revisionColumns = REVISIONS.filter(revision => revision >= 3).flatMap((revision): FlatColumn[] => {
  const group = "R" + revision;
  return [
    {group,label:"Submitted Date",cls:"prt-c-date",key:group.toLowerCase()+"Submitted"},
    {group,label:"Submitted No.",cls:"prt-c-no tdt-mono",key:group.toLowerCase()+"Transmittal"},
    {group,label:"Returned Date",cls:"prt-c-date",key:group.toLowerCase()+"Returned"},
    {group,label:"Status",cls:"tdt-c-status",key:group.toLowerCase()+"Status",
      show:v=>chip(v[group.toLowerCase()+"Status"] as string|null)},
  ];
});
const submittedDate=(v:FlatValues)=>{const n=latestRev(v);return n===null?null:v[`r${n}Submitted`] as string|null;};

export const DRAWING_CONFIG:FlatConfig={
  api:"/dash-api/trackers/drawing",noun:"drawing",heading:"Drawings",addLabel:"Add drawing",
  emptyTitle:"No drawings yet",
  fields:DRAWING_FIELDS,blank:emptyDrawing,
  lead:{service:"service",title:"title",serviceLabel:"Service",titleLabel:"Drawing Title"},
  docOf:v=>String(v.ourDrawingNo||v.refDrawingNo||v.title||"drawing"),
  columns:[
    {group:"Drawing",label:"Drawing Type",cls:"prt-c-cmp",key:"drawingType"},
    {group:"Drawing",label:"Area / Floor",cls:"prt-c-fix",key:"area"},
    {group:"GFC drawing received from client",label:"Drawing Type",cls:"prt-c-fix",key:"lodModel"},
    {group:"GFC drawing received from client",label:"Ref. Drawing No.",cls:"tdt-c-doc tdt-mono",key:"refDrawingNo"},
    {group:"GFC drawing received from client",label:"Ref. Rev",key:"refRev"},
    {group:"GFC drawing received from client",label:"Received",cls:"prt-c-date",key:"receivedDate"},
    {group:"GFC drawing received from client",label:"Submitted No. (In)",cls:"prt-c-no tdt-mono",key:"transmittalIn"},
    {group:"Convert to LOD",label:"Convert to LOD Model",cls:"prt-c-fix",key:"lodConvert"},
    {group:"Convert to LOD",label:"Submitted Date",cls:"prt-c-date",key:"lodSubmitted"},
    {group:"Convert to LOD",label:"Submission Target Date",cls:"prt-c-date",key:"lodTarget"},
    {group:"Convert to LOD",label:"Latest Status",cls:"tdt-c-status",key:"lodStatus",show:v=>chip(v.lodStatus as string|null)},
    {group:"Our shop drawing",label:"Our Drawing No.",cls:"tdt-c-doc tdt-mono",key:"ourDrawingNo"},
    {group:"Our shop drawing",label:"Submitted Date",cls:"prt-c-date",calc:v=>{const d=submittedDate(v);return d?<span className="dwg-sub"><b className="tdt-revtag">R{latestRev(v)}</b>{fmtDate(d)}</span>:null;},
      edit:{kind:"date",label:"Submitted Date",get:submittedDate,set:(v,d)=>({...v,[`r${writeRev(v)}Submitted`]:d})}},
    {group:"Our shop drawing",label:"Submitted Status",cls:"tdt-c-status",calc:v=>chip(latestStatus(v)),
      edit:{kind:"select",label:"Submitted Status",options:SHEET_STATUSES,can:v=>v.drawingType!==REFERENCE_ONLY,
        get:v=>latestStatus(v),set:setSheetStatus}},
    {group:"Our shop drawing",label:"Submission Target Date",cls:"prt-c-date",key:"targetSubmission",
      show:v=><span className={submissionOverdue(v,today())?"prt-late":""}>{fmtDate(v.targetSubmission as string|null)}</span>},
    ...revisionColumns,
    {group:"Latest status",label:"Latest Rev",calc:v=>{const revision=latestRev(v);return revision===null?null:"R"+revision;}},
    {group:"Latest status",label:"Latest Status",cls:"tdt-c-status",calc:v=>chip(latestStatus(v))},
    {group:"Latest status",label:"Days with Consultant",cls:"tdt-num",calc:(v,asOf)=>daysWithConsultant(v,asOf)},
    {group:"Latest status",label:"Approved Date",cls:"prt-c-date",calc:v=>fmtDate(approvedDate(v))},
    {group:"Issue to site",label:"Issued to Site",cls:"prt-c-date",key:"issuedDate"},
    {group:"Issue to site",label:"Hard Copies",cls:"tdt-num",key:"hardCopies"},
    {group:"As-built",label:"As-built Rev",key:"asbuiltRev"},
    {group:"As-built",label:"As-built Submitted",cls:"prt-c-date",key:"asbuiltDate"},
    {group:"As-built",label:"As-built Status",cls:"prt-c-cmp",key:"asbuiltStatus",show:v=>plain(v.asbuiltStatus as string|null)},
    {group:"Remarks",label:"Remarks",cls:"tdt-c-comment",key:"remarks"},
  ],
  stats:[
    {label:"Submitted",tone:"sub",match:submitted},
    {label:"Approved",tone:"ok",match:(v:FlatValues)=>latestStatus(v)==="Approved"},
    {label:"Approved with comments",tone:"okc",match:(v:FlatValues)=>latestStatus(v)==="Approved with Comments"},
    {label:"Review & resubmit",tone:"bad",match:(v:FlatValues)=>latestStatus(v)==="Review & Resubmit"},
    {label:"Rejected",tone:"bad",match:(v:FlatValues)=>latestStatus(v)==="Rejected"},
    {label:"Under review",tone:"review",match:(v:FlatValues)=>latestStatus(v)==="Under Review"},
    {label:"Pending",tone:"not",match:(v:FlatValues)=>latestStatus(v)==="Pending"},
    "gap",
    {label:"Submission overdue",tone:"bad",match:submissionOverdue},
    {label:"Issued to site",tone:"f1",match:(v:FlatValues)=>!!v.issuedDate},
    {label:"As-built submitted",tone:"f3",match:(v:FlatValues)=>!!v.asbuiltDate},
  ],
  picks:[
    {label:"Service",options:DRAWING_SERVICES,match:(v,x)=>v.service===x},
    {label:"Type",options:DRAWING_TYPES,match:(v,x)=>v.drawingType===x},
    {label:"Area",options:AREAS,match:(v,x)=>v.area===x},
    {label:"Latest status",options:LATEST_STATUSES,match:(v,x)=>latestStatus(v)===x},
  ],
  chart:{statusTitle:"Drawing status",serviceTitle:"Drawings by service",statusPick:"Latest status",
    statuses:chartStatuses(["Approved","Approved with Comments","Under Review","Review & Resubmit","Rejected","For Reference","Pending"],{"Approved with Comments":"Approved with comments","Review & Resubmit":"Review & resubmit"}),
    statusOf:v=>latestStatus(v),done:v=>{const s=latestStatus(v);return s==="Approved"||s==="Approved with Comments";},doneLabel:"approved",doneFoot:"approved, including comments"},
  searchHint:"Search title, drawing no., transmittal, remarks",
  search:(v:FlatValues)=>[v.title,v.refDrawingNo,v.ourDrawingNo,v.transmittalIn,v.remarks,...REVISIONS.map(n=>v[`r${n}Transmittal`])].join(" "),
  late:submissionOverdue,
  strip:(v,asOf)=>{const n=latestRev(v),d=daysWithConsultant(v,asOf);return <>
    {chip(latestStatus(v))}
    <span>Latest rev <b>{n===null?"—":`R${n}`}</b></span>
    <span>Days with consultant <b>{d??"—"}</b></span>
    <span>Approved <b>{fmtDate(approvedDate(v))||"—"}</b></span>
    {submissionOverdue(v,asOf)&&<span className="prt-late">Submission overdue</span>}
  </>;},
};

/** Drawing tracker for one dashboard project (Trackers → Drawing). */
export default function DrawingTracker({projectId,onBack}:{projectId:string;onBack?:()=>void}){
  return <FlatTracker config={DRAWING_CONFIG} projectId={projectId} onBack={onBack}/>;
}

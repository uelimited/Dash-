"use client";
import ServicePicker from "@/sidebar/trackers/shared/service-picker";
import TrackerExcel from "@/sidebar/trackers/shared/tracker-excel";
import type {overviewTrackerScope} from "@/lib/tracker";
import {useCallback,useEffect,useMemo,useRef,useState,type ReactNode} from "react";
import {Plus,X,Trash2,Pencil,ChevronDown,ChevronRight,Link2,SlidersHorizontal,MessageSquarePlus,Check} from "lucide-react";
import {tdsColors} from "@/lib/chart-palette";
import {pct} from "@/lib/project";
import {TRACKER_STATUS} from "@/sidebar/trackers/shared/tracker-overview-rows";
import {TDS_FIELDS,TDS_SERVICES,TDS_STATUSES,NOT_SUBMITTED,INSTALLATION_PRIORITIES,PRIORITIES,MAX_REVISIONS,fixChoices,
  latestRevision,latestStatus,countItems,revisionLabel,newRevision,emptyItem,tenderMakeOptions,
  type TdsItem,type TdsItemInput,type TdsPayload,type TdsRevision,type TdsStatus} from "./schema";
import {FinalMakePicker} from "@/sidebar/trackers/shared/final-make-picker";
import {today,fmtDate,same,request,MoreContext,Clamp,ClampCell,DatePick,DateCellButton,Stat,Drop,Blank,Pick,Popover,Confirm,SheetToolbar,SheetActions,SheetHeading,SheetColumnLinks,scrollToSheetGroup,useUndo,useFullScreen,draftStep,savedStep} from "@/sidebar/trackers/shared/sheet-ui";
import "@/sidebar/trackers/shared/sheet.css";
import "@/sidebar/trackers/shared/procurement-tracker.css";

const send=(projectId:string,method:string,body:unknown)=>request(`${API}?project=${encodeURIComponent(projectId)}`,method,body);
const API="/dash-api/trackers/tds";
const statusClass=(s:string|null)=>!s?"none":s==="Approved"?"ok":s==="Approved with Comments"?"okc":s==="Under Review"?"review":"bad";
const toInput=(i:TdsItem):TdsItemInput=>{const {id:_i,projectId:_p,position:_o,version:_v,...rest}=i;return structuredClone(rest);};

type Filters={search:string;service:string;status:string;fix:string;priority:string;overdue:boolean};
const noFilters:Filters={search:"",service:"",status:"",fix:"",priority:"",overdue:false};
// revInfo: one revision's status and dates (click R0 / R1 … in a date cell); revComment: one revision's comment.
type PopKind="fix"|"priority"|"status"|"comment"|"makes"|"remarks"|"revInfo"|"revComment";
type Pop={kind:PopKind;itemId:string;anchor:DOMRect;rev?:number};
type Mutate=(change:(v:TdsItemInput)=>TdsItemInput)=>void;


// Approval chart: the tracker's statuses, in the colours of the project TDS charts.
const ALL_APPROVALS="All approvals";
const CHART_STATUSES=[
  {key:"Approved",label:"Approved",color:tdsColors["Approved"]},
  {key:"Approved with Comments",label:"Approved with comments",color:tdsColors["Approved with comments"]},
  {key:"Under Review",label:"Under review",color:tdsColors["Under review"]},
  {key:"Rejected",label:"Rejected",color:tdsColors["Rejected"]},
  {key:NOT_SUBMITTED,label:"Pending",color:tdsColors["Not recorded"]},
];
/** Filters sent by a click on the project Overview (?trade=FPS&status=Approved&workStage=First fix). */
function filtersFromLink():Filters{
  if(typeof window==="undefined")return noFilters;
  const q=new URLSearchParams(window.location.search),trade=q.get("trade")??"",status=TRACKER_STATUS[q.get("status")??""]??"";
  return {...noFilters,service:(TDS_SERVICES as readonly string[]).includes(trade)?trade:"",status,fix:q.get("workStage")==="First fix"?"First Fix":""};
}
const statusKey=(v:TdsItemInput)=>latestStatus(v)??NOT_SUBMITTED;
const isApproved=(v:TdsItemInput)=>{const s=latestStatus(v);return s==="Approved"||s==="Approved with Comments";};

/** Returns the revisions with the latest one guaranteed to exist (R0 for a brand-new item). */
const withLatest=(v:TdsItemInput)=>v.revisions.length?v.revisions:[newRevision(0)];
const setRevision=(v:TdsItemInput,n:number,patch:Partial<TdsRevision>):TdsItemInput=>({...v,revisions:withLatest(v).map(r=>r.revision===n?{...r,...patch}:r)});
const addRevision=(v:TdsItemInput):TdsItemInput=>{const next=Math.max(-1,...v.revisions.map(r=>r.revision))+1;return next>=MAX_REVISIONS?v:{...v,revisions:[...v.revisions,newRevision(next)]};};

/** TDS tracker for one dashboard project (shown under Trackers → TDS). */
export default function TdsTracker({projectId,onBack,overviewScope}:{projectId:string;onBack?:()=>void;overviewScope?:ReturnType<typeof overviewTrackerScope>}){
  const canEdit=true;
  const [data,setData]=useState<TdsPayload|null>(null);
  const [error,setError]=useState("");
  const [filters,setFilters]=useState<Filters>(()=>overviewScope ? noFilters : filtersFromLink());
  const [overviewFilterCleared,setOverviewFilterCleared]=useState(false);
  const activeOverviewScope=overviewFilterCleared ? undefined : overviewScope;
  const [drafts,setDrafts]=useState<Record<string,TdsItemInput>>({});
  const [saving,setSaving]=useState(false);
  const [pop,setPop]=useState<Pop|null>(null);
  const [editing,setEditing]=useState<{item:TdsItem|null;input:TdsItemInput}|null>(null);
  const [deleting,setDeleting]=useState<TdsItem|null>(null);
  const [message,setMessage]=useState("");
  const [more,setMore]=useState<{anchor:DOMRect;title:string;body:ReactNode}|null>(null);
  const sheet=useRef<HTMLDivElement>(null);
  const undo=useUndo();
  const fullScreen=useFullScreen();
  const itemsRef=useRef<TdsItem[]>([]);

  const load=useCallback(async()=>{
    setError("");
    try{
      const res=await fetch(`${API}?project=${encodeURIComponent(projectId)}`,{cache:"no-store",credentials:"same-origin"});
      const body=await res.json();
      if(!res.ok)throw new Error(body.error||"TDS tracker could not be loaded.");
      setData(body);setDrafts({});
    }catch(e:any){setError(e.message);}
  },[projectId]);
  useEffect(()=>{void load();},[load]);
  // PO status and released date are owned by the Procurement tracker: pick up its latest values when this tab regains focus, and every 30 s.
  useEffect(()=>{
    const refresh=async()=>{
      if(document.hidden)return;
      try{const res=await fetch(`${API}?project=${encodeURIComponent(projectId)}`,{cache:"no-store",credentials:"same-origin"});if(!res.ok)return;
        const body=await res.json();setData(d=>d&&({...d,procurementStatuses:body.procurementStatuses,procurementReleasedDates:body.procurementReleasedDates}));}catch{}
    };
    const timer=setInterval(refresh,30000);window.addEventListener("focus",refresh);
    return()=>{clearInterval(timer);window.removeEventListener("focus",refresh);};
  },[projectId]);
  useEffect(()=>{if(message){const t=setTimeout(()=>setMessage(""),3000);return()=>clearTimeout(t);}},[message]);
  const dirty=Object.keys(drafts).length;
  useEffect(()=>{
    if(!dirty)return;
    const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue="";};
    window.addEventListener("beforeunload",warn);return()=>window.removeEventListener("beforeunload",warn);
  },[dirty]);
  useEffect(()=>{
    const close=()=>{setPop(null);setMore(null);},el=sheet.current;
    el?.addEventListener("scroll",close);window.addEventListener("resize",close);
    return()=>{el?.removeEventListener("scroll",close);window.removeEventListener("resize",close);};
  },[data]);

  const items=data?.items??[];
  const serviceOptions=[...new Set([...TDS_SERVICES,...items.map(item=>item.service)])];
  itemsRef.current=items;
  // S. No. is the row's place in the sheet, so it always runs 1, 2, 3 … and closes up after a delete.
  const rows=useMemo(()=>items.map((item,i)=>({item,v:drafts[item.id]??toInput(item),n:i+1})),[items,drafts]);
  const columnGroups = [
    {name:"Material",span:5},{name:"Priority",span:3},
    {name:"TDS submissions",span:5},{name:"Procurement",span:2},{name:"Remarks",span:1},
  ];
  const asOf=today();
  const isOverdue=(v:TdsItemInput)=>{const r=latestRevision(v);return !!r?.targetDate&&r.targetDate<asOf&&!r.submissionDate&&!r.status;};
  const counts=useMemo(()=>countItems(rows.map(r=>r.v)),[rows]);
  const overdueCount=rows.filter(r=>isOverdue(r.v)).length;
  const matches=(v:TdsItemInput)=>{
    const q=filters.search.trim().toLowerCase();
    return (!filters.service||v.service===filters.service)
      &&(!filters.status||(filters.status===ALL_APPROVALS?isApproved(v):statusKey(v)===filters.status))
      &&(!filters.fix||v.installationPriority===filters.fix)
      &&(!filters.priority||v.priority===filters.priority)
      &&(!filters.overdue||isOverdue(v))
      &&(!q||[v.documentNo,v.description,v.tenderMakes,v.finalMake,...v.proposedMakes,v.remarks,...v.revisions.map(r=>r.comment)].join(" ").toLowerCase().includes(q));
  };
  const scopedRows=activeOverviewScope ? rows.filter(row=>activeOverviewScope.ids.has(row.item.id)) : rows;
  const shown=scopedRows.filter(({v})=>matches(v));
  const servicesInTable=new Set(shown.map(({v})=>v.service));

  const ringItems=rows.map(row=>row.v);
  const ringCount=(key:string)=>ringItems.filter(v=>statusKey(v)===key).length;
  const ringApproved=ringItems.filter(isApproved).length;
  const ringStatus=CHART_STATUSES.find(status=>status.key===filters.status);
  const ringValue=ringStatus?ringCount(ringStatus.key):ringApproved;
  const ringLabel=ringStatus?.label??"Approved";
  const filtered=!!activeOverviewScope||!same(filters,noFilters);
  const toggle=(key:"status"|"fix"|"priority",value:string)=>setFilters(f=>({...f,[key]:f[key]===value?"":value}));

  function mutate(item:TdsItem):Mutate{
    return change=>{
      const original=toInput(item);
      const before=drafts[item.id];
      const previous=before??original;
      const next=change(structuredClone(previous));
      if(same(next,previous))return;
      undo.push(draftStep(setDrafts,item.id,before,original,saveCtx));
      setDrafts(current=>{
        const updated={...current};
        if(same(next,original))delete updated[item.id];
        else updated[item.id]=next;
        return updated;
      });
    };
  }
  function openPop(kind:PopKind,item:TdsItem,el:HTMLElement,rev?:number){
    setPop(p=>p&&p.kind===kind&&p.itemId===item.id&&p.rev===rev?null:{kind,itemId:item.id,anchor:el.getBoundingClientRect(),rev});
  }
  function upsert(list:TdsItem[]){
    setData(d=>d&&({...d,items:list.reduce((acc,item)=>acc.some(x=>x.id===item.id)?acc.map(x=>x.id===item.id?item:x):[...acc,item],d.items)}));
  }
  const removeRow=(id:string)=>setData(d=>d&&({...d,items:d.items.filter(x=>x.id!==id)}));
  const saveCtx={send:(method:string,body:unknown)=>send(projectId,method,body),current:()=>itemsRef.current,upsert};
  async function runUndo(){
    setError("");
    try{const label=await undo.undo();if(label)setMessage(`Undone: ${label}`);}catch(e:any){setError(e.message);}
  }
  async function saveAll(){
    if(!dirty)return;
    setSaving(true);setError("");
    try{
      const changes=Object.entries(drafts).map(([id,item])=>({id,version:items.find(i=>i.id===id)!.version,item}));
      const result=await send(projectId,"PUT",{changes});
      upsert(result.items);setDrafts({});setMessage(`${result.items.length} ${result.items.length===1?"row":"rows"} saved`);
      undo.commit(changes.map(change=>change.id),true);
    }catch(e:any){setError(e.message);}finally{setSaving(false);}
  }
  const actions=data&&<SheetActions addLabel="Add submittal"
      onAdd={canEdit&&data?.project?()=>setEditing({item:null,input:emptyItem()}):undefined}
      dirty={dirty} saving={saving} onSave={()=>void saveAll()} onDiscard={()=>{setDrafts({});setPop(null);undo.clear();}}
      undo={canEdit?undo:undefined} onUndo={()=>void runUndo()} {...fullScreen}/>;
  const showMore=useCallback((anchor:DOMRect,title:string,body:ReactNode)=>setMore({anchor,title,body}),[]);

  if(error&&!data)return <div className="tdt-page"><div className="tdt-alert">{error}<button onClick={()=>void load()}>Retry</button></div></div>;
  if(!data)return <div className="tdt-page"><p className="tdt-muted">Loading TDS…</p></div>;

  const popRow=pop&&rows.find(r=>r.item.id===pop.itemId);
  const dirtyField=(item:TdsItem,v:TdsItemInput,pick:(x:TdsItemInput)=>unknown)=>drafts[item.id]&&!same(pick(v),pick(toInput(item)))?" tdt-dirty":"";
  const trigger=(kind:PopKind,item:TdsItem,label:string)=>({"data-pop-trigger":"",onClick:(e:React.MouseEvent<HTMLElement>)=>openPop(kind,item,e.currentTarget),"aria-label":label,"aria-expanded":pop?.kind===kind&&pop.itemId===item.id});

  return <MoreContext.Provider value={showMore}><div className="tdt-page">
    <SheetToolbar onBack={onBack}/>

    {error&&<div className="tdt-alert" role="alert">{error}<button onClick={()=>setError("")} aria-label="Dismiss"><X size={14}/></button></div>}
    {message&&<div className="tdt-toast" role="status">{message}</div>}

    <div className="register-dashboard">
      <div className="register-scope">
        <div className="register-scope-options">
          <label><span>Service</span><select aria-label="Service filter" value={filters.service} onChange={e=>setFilters(f=>({...f,service:e.target.value}))}><option value="">All services</option>{serviceOptions.map(s=><option key={s}>{s}</option>)}</select></label>
          <label className="work-stage-select"><span>Installation priority</span><select aria-label="Installation priority filter" value={filters.fix} onChange={e=>setFilters(f=>({...f,fix:e.target.value}))}><option value="">All fixes</option>{INSTALLATION_PRIORITIES.map(s=><option key={s}>{s}</option>)}</select></label>
          <label><span>Priority</span><select aria-label="Priority filter" value={filters.priority} onChange={e=>setFilters(f=>({...f,priority:e.target.value}))}><option value="">All priorities</option>{PRIORITIES.map(p=><option key={p} value={p}>Priority {p}</option>)}</select></label>
          <label><span>Status</span><select aria-label="Status filter" value={filters.status} onChange={e=>setFilters(f=>({...f,status:e.target.value}))}>
            <option value="">All statuses</option>{TDS_STATUSES.map(status=><option key={status}>{status}</option>)}
            <option value={NOT_SUBMITTED}>{NOT_SUBMITTED}</option><option value={ALL_APPROVALS}>{ALL_APPROVALS}</option>
          </select></label>
          {overdueCount>0&&<button className={`tdt-chip warn ${filters.overdue?"on":""}`} onClick={()=>setFilters(f=>({...f,overdue:!f.overdue}))}>{overdueCount} past target date</button>}
          {activeOverviewScope&&<span>Overview filter: {activeOverviewScope.label}</span>}
          {filtered&&<button className="clear-filters" onClick={()=>{setFilters(noFilters);setOverviewFilterCleared(true);}}>Clear all filters</button>}
        </div>
      </div>

      <div className="register-charts">
        <section className="chart-card register-approval"><div className="chart-heading"><div><h2>Approval status</h2><p>{ringItems.length} submittals · all services</p></div><button className={`chart-filter-reset ${!filters.status?"active":""}`} onClick={()=>setFilters(f=>({...f,status:""}))}>All statuses</button></div>
          <div className="approval-layout"><button className="approval-ring ring-filter" aria-label={`${ringLabel}: ${ringValue} of ${ringItems.length}. Toggle all approvals filter.`} aria-pressed={filters.status===ALL_APPROVALS} onClick={()=>toggle("status",ALL_APPROVALS)}><svg viewBox="0 0 180 180" aria-hidden="true"><circle cx="90" cy="90" r="70" fill="none" stroke="#f0f3f7" strokeWidth="17"/>{(()=>{let offset=0;return CHART_STATUSES.map(s=>{const count=ringCount(s.key),length=ringItems.length?count/ringItems.length*100:0,start=offset;offset+=length;return length>0?<circle key={s.key} cx="90" cy="90" r="70" fill="none" stroke={s.color} strokeWidth="17" pathLength="100" strokeDasharray={`${Math.max(0,length-(length===100?0:.8))} 100`} strokeDashoffset={-start} transform="rotate(-90 90 90)"><title>{`${s.label}: ${count} of ${ringItems.length}`}</title></circle>:null;});})()}</svg><span className="ring-label"><strong>{ringItems.length?`${pct(ringValue,ringItems.length)}%`:"—"}</strong><span>{ringLabel}</span></span></button>
            <div className="approval-legend">{CHART_STATUSES.map(s=>{const count=ringCount(s.key);return <button key={s.key} className={filters.status===s.key?"chart-filter-active":""} aria-pressed={filters.status===s.key} aria-label={`Filter TDS ${s.label}: ${count} out of ${ringItems.length}`} onClick={()=>toggle("status",s.key)}><i className="chart-dot" style={{background:s.color}}/><span>{s.label}</span><b>{count}/{ringItems.length}</b><ChevronRight size={12}/></button>;})}</div></div>
          <div className="register-chart-foot"><span><b>{ringValue} out of {ringItems.length}</b> {ringStatus?ringStatus.label.toLowerCase():"approved, including comments"}</span><span>Select a status to filter rows</span></div>
        </section>
        <section className="chart-card register-trades"><div className="chart-heading"><div><h2>Submissions by service</h2><p>All submittals · select a status segment</p></div><span className="trade-total-label">Approved / total</span></div>
          <div className="submission-trades">{serviceOptions.filter(svc=>servicesInTable.has(svc)).map(svc=>{const list=ringItems.filter(v=>v.service===svc),approved=list.filter(isApproved).length;return <div key={svc} className={`submission-trade ${filters.service===svc?"selected":filters.service?"dimmed":""}`}><button className="submission-trade-name" aria-pressed={filters.service===svc} onClick={()=>setFilters(f=>({...f,service:f.service===svc?"":svc}))}>{svc}</button><div className="submission-stack">{CHART_STATUSES.map(s=>{const count=list.filter(v=>statusKey(v)===s.key).length;return count?<button key={s.key} title={`${svc} · ${s.label}: ${count}/${list.length}`} style={{width:`${count/list.length*100}%`,background:s.color}} aria-label={`${svc}, ${s.label}: ${count} submittals`} onClick={()=>setFilters(f=>({...f,service:svc,status:s.key}))}/>:null;})}</div><span>{approved}<em>/{list.length}</em></span></div>;})}</div>
          <div className="register-chart-foot"><span>Counts use each service's total</span><button onClick={()=>setFilters(f=>({...f,service:"",status:""}))}>All services<ChevronRight size={12}/></button></div>
        </section>
      </div>

      <section className={`surface complete-tracker tdt-register${fullScreen.full?" tdt-full":""}`}>
        <SheetHeading title="All submittals" rowLabel="submittals" shown={shown.length} total={items.length}
          filtered={filtered} search={filters.search} onSearch={search=>setFilters(f=>({...f,search}))}
          placeholder="Search documents, makes or comments" actions={actions}/>
        <SheetColumnLinks groups={columnGroups} onJump={name=>scrollToSheetGroup(sheet.current,name)}/>
        <div className="tdt-sheet-wrap" ref={sheet}>
          <table className="tdt-sheet prt-sheet">
            <thead>
              <tr className="prt-groups">
                <th colSpan={3} className="tdt-sticky prt-g-lead"/>
                {columnGroups.map(({name,span},index)=><th key={name} colSpan={span} data-group={name}
                  className={`prt-g prt-g${index}`}>{name}</th>)}
              </tr>
              <tr className="prt-cols">
              <th className="tdt-c-sno tdt-sticky">S. No.</th><th className="tdt-c-svc tdt-sticky">Service</th><th className="tdt-c-desc tdt-sticky">Description</th>
              <th className="tdt-c-doc">Document No.</th><th>Quantity</th><th>Unit</th><th className="tdt-c-makes">Tender Makes</th><th className="tdt-c-makes">Final Make</th>
              <th>Installation Priority</th><th>Priority</th><th>Lead Time (Days)</th><th className="tdt-c-dates">Target Date</th><th className="tdt-c-status">Latest Status</th><th className="tdt-c-dates">Latest Submission Date</th>
              <th className="tdt-c-dates">Reply Date</th><th className="tdt-c-comment">Comment</th>
             <th>PO Status</th><th className="tdt-c-dates">PO Released Date</th><th className="tdt-c-comment">Remarks</th>
            </tr></thead>
            <tbody>
              {shown.map(({item,v,n})=>{
                const s=latestStatus(v),late=isOverdue(v),comments=[...withLatest(v)].sort((a,b)=>a.revision-b.revision);
                const targetDate=latestRevision(v)?.targetDate??null;
                return <tr key={item.id} className={`${late?"tdt-late":""}${drafts[item.id]?" tdt-row-dirty":""}`}>
                  <td className="tdt-c-sno tdt-sticky"><div className="tdt-sno"><span>{n}</span>{canEdit&&<span className="tdt-row-actions">
                    <button onClick={()=>setEditing({item,input:v})} aria-label={`Edit ${v.documentNo}`} title="Edit"><Pencil size={12}/></button></span>}</div></td>
                  <td className="tdt-c-svc tdt-sticky">{canEdit?<button type="button" className="tdt-cellbtn" aria-label={`Edit service for ${v.documentNo}`} onClick={()=>setEditing({item,input:v})}><span className="tdt-svc">{v.service}</span></button>:<span className="tdt-svc">{v.service}</span>}</td>
                  <td className="tdt-c-desc tdt-sticky"><div className="tdt-iconcell"><Clamp title={v.documentNo} lines={2}>{v.description}</Clamp>{canEdit&&<button type="button" className="tdt-cellicon" aria-label={`Edit description for ${v.documentNo}`} onClick={()=>setEditing({item,input:v})}><Pencil size={13}/></button>}</div></td>
                  <td className="tdt-c-doc tdt-mono"><Clamp title="Document No.">{v.documentNo}</Clamp></td>
                  <td className="tdt-c-qty tdt-num"><Clamp title="Quantity" lines={2}>{v.quantity}</Clamp></td><td>{v.unit}</td>
                  <td className="tdt-c-makes tdt-pre"><Clamp title="Tender makes" lines={2}>{v.tenderMakes}</Clamp></td>
                  {v.finalMake&&canEdit?<ClampCell className={`tdt-c-makes tdt-edit${dirtyField(item,v,x=>x.finalMake)}`} title="Final make"
                    trigger={trigger("makes",item,`Choose final make for ${v.documentNo}`)} icon={<ChevronDown size={13}/>}>{v.finalMake}</ClampCell>
                  :<td className={`tdt-c-makes tdt-edit${dirtyField(item,v,x=>x.finalMake)}${canEdit?" tdt-fill":""}`}>
                    {canEdit?<button className="tdt-cellbtn" {...trigger("makes",item,`Choose final make for ${v.documentNo}`)}><span>{v.finalMake||<span className="tdt-add">Select make</span>}</span><ChevronDown size={13} className="tdt-cell-hint"/></button>:v.finalMake||"—"}
                  </td>}
                  <td>{v.installationPriority??<span className="tdt-zero">—</span>}</td>
                  <td>{v.priority?<span className={`tdt-prio p${v.priority}`}>{v.priority}</span>:<span className="tdt-zero">—</span>}</td>
                  <td className="tdt-num">{v.leadTimeDays??""}</td>
                  <td className={`tdt-c-dates tdt-edit${dirtyField(item,v,x=>latestRevision(x)?.targetDate)}${canEdit?" tdt-fill":""}`}>
                    {canEdit?<DateCellButton value={targetDate} label={`Set target date for ${v.documentNo}`}
                      onPick={date=>mutate(item)(x=>setRevision(x,latestRevision(x)?.revision??0,{targetDate:date}))}>
                      {fmtDate(targetDate)||"—"}
                    </DateCellButton>:fmtDate(targetDate)||"—"}
                  </td>
                  <td className={`tdt-edit${dirtyField(item,v,x=>latestStatus(x))}`}><Drop canEdit={canEdit} props={trigger("status",item,`Set latest status for ${v.documentNo}`)}><Status value={s}/></Drop></td>
                  {(["submissionDate","replyDate"] as const).map(key=>{
                    const list=[...withLatest(v)].sort((a,b)=>a.revision-b.revision),last=list.at(-1)?.revision;
                    return <td key={key} className={`tdt-c-dates tdt-edit${dirtyField(item,v,x=>x.revisions.map(r=>r[key]))}`}>
                      <div className="tdt-iconcell">
                        <RevList hideInitialLabel list={list.filter(r=>r[key]).map(r=>({n:r.revision,text:fmtDate(r[key]),old:r.revision!==last}))}
                          onPick={(n,el)=>openPop("revInfo",item,el,n)} label={n=>`${revisionLabel(n)} details for ${v.documentNo}`}/>
                        {canEdit&&<DatePick max={asOf} label={`Set ${key==="replyDate"?"reply":"submission"} date for ${v.documentNo}`} onPick={date=>mutate(item)(x=>
                          key==="replyDate"?setRevision(x,latestRevision(x)?.revision??0,{replyDate:date}):addSubmissionDate(x,date))}/>}
                      </div></td>;
                  })}
                  <td className={`tdt-c-comment tdt-edit${dirtyField(item,v,x=>x.revisions.map(r=>r.comment))}`}>
                    <div className="tdt-iconcell">
                      <RevList list={comments.filter(r=>r.comment.trim()).map(r=>({n:r.revision,text:r.comment}))}
                        onPick={(n,el)=>openPop("revComment",item,el,n)} label={n=>`${revisionLabel(n)} comment for ${v.documentNo}`}/>
                      {canEdit&&<button className="tdt-cellicon" {...trigger("comment",item,`Comments for ${v.documentNo}`)}><MessageSquarePlus size={14}/></button>}
                    </div></td>
                  <td><PoStatus value={fromProcurement(data?.procurementStatuses,item)}/></td>
                  {/* Read live from the Procurement tracker's PO / LOI Released Date; changed only there. */}
                  <td className="tdt-c-dates" title="PO / LOI Released Date from the Procurement tracker. Update it there."><span className="tdt-linked">{fmtDate(fromProcurement(data?.procurementReleasedDates,item)??null)||"—"}<Link2 size={12} aria-label="Linked to Procurement tracker"/></span></td>
                  <td className={`tdt-c-comment tdt-edit${dirtyField(item,v,x=>x.remarks)}`}>
                    <div className="tdt-iconcell">
                      <Clamp title="Remarks" lines={2}>{v.remarks?<span className="tdt-pre">{v.remarks}</span>:<span className="tdt-zero">—</span>}</Clamp>
                      {canEdit&&<button className="tdt-cellicon" {...trigger("remarks",item,`Edit remarks for ${v.documentNo}`)}><Pencil size={13}/></button>}
                    </div></td>
                </tr>;
              })}
            </tbody>
          </table>
          {!shown.length&&<div className="tdt-none">{items.length ? "No submittals match these filters." : "No TDS items yet"}</div>}
        </div>
        <TrackerExcel name={data.project?.code + " - TDS tracker"}
          columns={[...TDS_FIELDS.filter(f=>f.key!=="proposedMakes"),{key:"targetDate",label:"Target Date"},{key:"revisionHistory",label:"Revision history"},{key:"poStatus",label:"PO Status"},{key:"poReleasedDate",label:"PO Released Date"}]}
          rows={items.map(item=>({...item,targetDate:latestRevision(item)?.targetDate,revisionHistory:item.revisions.map(revision=>[
            revisionLabel(revision.revision),revision.targetDate,revision.submissionDate,revision.replyDate,revision.status,revision.comment,
          ].filter(Boolean).join(" | ")).join("\n"),poStatus:fromProcurement(data.procurementStatuses,item),poReleasedDate:fromProcurement(data.procurementReleasedDates,item)}))}/>
      </section>
    </div>

    {pop&&popRow&&<CellPopover pop={pop} item={popRow.item} value={popRow.v} mutate={mutate(popRow.item)} canEdit={canEdit} onClose={()=>setPop(null)}/>}

    {deleting&&<Confirm title={`Delete ${deleting.documentNo}?`} text={`“${deleting.description}” and all its revisions will be removed. This cannot be undone.`}
      onCancel={()=>setDeleting(null)} onConfirm={async()=>{
        await send(projectId,"DELETE",{id:deleting.id,version:deleting.version});
        removeRow(deleting.id);undo.clear();
        setDrafts(d=>{const c={...d};delete c[deleting.id];return c;});
        setDeleting(null);setMessage("Submittal deleted");
      }}/>}

    {more&&<Popover anchor={more.anchor} width={400} title={more.title} onClose={()=>setMore(null)}><div className="tdt-more-body">{more.body}</div></Popover>}

    {editing&&data.project&&<Editor serviceOptions={serviceOptions} projectId={data.project.id} editing={editing} canEdit={canEdit} onClose={()=>setEditing(null)}
      onDelete={editing.item?()=>{const item=editing.item!;setEditing(null);setDeleting(item);}:undefined}
      onSaved={(item,msg)=>{
        if(editing.item){
          undo.commit([item.id]);
          undo.push(savedStep(saveCtx,`edit of ${item.documentNo}`,item.id,editing.input));
        }
        upsert([item]);setDrafts(d=>{const c={...d};delete c[item.id];return c;});setEditing(null);setMessage(msg);}}/>}
  </div></MoreContext.Provider>;
}

/** Fill the current revision's first submission date, then append a revision for each new date. */
function addSubmissionDate(value:TdsItemInput,date:string):TdsItemInput{
  const current={...value,revisions:withLatest(value)};
  const latest=latestRevision(current)!;
  if(!latest.submissionDate)return setRevision(current,latest.revision,{submissionDate:date});
  if(latest.submissionDate===date)return value;
  const next=addRevision(current);
  return next===current?value:setRevision(next,latest.revision+1,{submissionDate:date});
}

function Status({value}:{value:TdsStatus|null}){return <span className={`tdt-status ${statusClass(value)}`}>{value??NOT_SUBMITTED}</span>;}
/** Value of the linked procurement row: the same record, else the row with the same Document No. */
function fromProcurement<T>(values:Record<string,T>|undefined,item:TdsItem):T|undefined{
  return values&&(item.id in values?values[item.id]:values[item.documentNo.trim().toLowerCase()]);
}
/** Procurement stage. Light green once the PO is out (a delivered item has its PO too). */
function PoStatus({value}:{value?:string}){return value==="PO sent"||value==="Delivered"?<span className="tdt-status ok">{value}</span>:<>{value??"—"}</>;}
/** Final make chosen in the Procurement tracker (same Document No.). */
/** R0, R1 … entries. With onPick, each entry is clickable (shows that revision's details). */
function RevList({list,onPick,label,hideInitialLabel=false}:{hideInitialLabel?:boolean;list:{n:number;text:string;late?:boolean;old?:boolean}[];onPick?:(n:number,el:HTMLElement)=>void;label?:(n:number)=>string}){
  if (!list.length) return <span className="tdt-zero">—</span>;
  return <Clamp title="revisions" fade={false}>
    <ul className="tdt-revlist">{list.map(r=>{
      return <li key={r.n} className={r.late?"late":""}>
        {onPick?<button type="button" className="tdt-revbtn" data-pop-trigger aria-label={label?.(r.n)} onClick={e=>onPick(r.n,e.currentTarget)}>{(!hideInitialLabel||r.n!==0)&&<b>{revisionLabel(r.n)}</b>}<span>{r.text}</span></button>
          :<>{(!hideInitialLabel||r.n!==0)&&<b>{revisionLabel(r.n)}</b>}<span>{r.text}</span></>}
      </li>;
    })}</ul>
  </Clamp>;
}
function CellPopover({pop,item,value,mutate,canEdit,onClose}:{pop:Pop;item:TdsItem;value:TdsItemInput;mutate:Mutate;canEdit:boolean;onClose:()=>void}){
  const latest=latestRevision(value)?.revision??0;
  const menu=(title:string,options:readonly (string|null)[],current:string|null,apply:(o:string|null)=>void,label=(o:string|null)=>o??"—")=>
    <Popover anchor={pop.anchor} width={190} label={title} compact onClose={onClose}>
      <div className="tdt-menu">{options.map(o=><button key={o??"none"} className={o===current?"on":""} onClick={()=>{apply(o);onClose();}}>{label(o)}{o===current&&<Check size={13}/>}</button>)}</div>
    </Popover>;
  switch(pop.kind){
    case "fix":return menu("Installation priority",[...INSTALLATION_PRIORITIES,null],value.installationPriority,o=>mutate(v=>({...v,installationPriority:o})));
    case "priority":return menu("Priority",[...PRIORITIES,null],value.priority,o=>mutate(v=>({...v,priority:o})));
    case "status":return menu(`Latest status (${revisionLabel(latest)})`,[null,...TDS_STATUSES],latestStatus(value),o=>mutate(v=>setRevision(v,latest,{status:o as TdsStatus|null})),o=>o??NOT_SUBMITTED);
    case "comment":
      return <Popover anchor={pop.anchor} width={320} title="Comments" onClose={onClose}>
        <div className="tdt-pop-rows">{withLatest(value).map(r=><label key={r.revision} className="tdt-pop-row top"><b>{revisionLabel(r.revision)}</b>
          <textarea rows={2} value={r.comment} placeholder={`Comment for ${revisionLabel(r.revision)}`} onChange={e=>mutate(v=>setRevision(v,r.revision,{comment:e.target.value}))}/></label>)}</div>
        <RevisionFooter value={value} mutate={mutate} onClose={onClose}/>
      </Popover>;
    case "revInfo":{
      const revision=withLatest(value).find(entry=>entry.revision===pop.rev);
      if(!revision)return null;
      const edit=(patch:Partial<TdsRevision>)=>mutate(current=>setRevision(current,revision.revision,patch));
      const dateFields=[
        {key:"targetDate",label:"Target date"},
        {key:"submissionDate",label:"Submission date",max:today()},
        {key:"replyDate",label:"Reply date",max:today()},
      ] as const;
      return <Popover key={revision.revision} anchor={pop.anchor} width={320} title={`${revisionLabel(revision.revision)} submission`} onClose={onClose}>
        {canEdit?<div className="tdt-pop-rows">
          <label className="tdt-pop-row"><b>Status</b><select value={revision.status??""} onChange={e=>edit({status:(e.target.value||null) as TdsStatus|null})}>
            <option value="">{NOT_SUBMITTED}</option>
            {TDS_STATUSES.map(status=><option key={status} value={status}>{status}</option>)}
          </select></label>
          {dateFields.map(field=><label key={field.key} className="tdt-pop-row">
            <b>{field.label}</b><input type="date" value={revision[field.key]??""} max={"max" in field?field.max:undefined}
              onChange={e=>edit({[field.key]:e.target.value||null})}/>
          </label>)}
          <label className="tdt-pop-row top"><b>Comment</b><textarea rows={3} value={revision.comment}
            onChange={e=>edit({comment:e.target.value})}/></label>
        </div>:<dl className="tdt-revinfo">
          <dt>Status</dt><dd><Status value={revision.status}/></dd>
          {dateFields.map(field=><div key={field.key} style={{display:"contents"}}><dt>{field.label}</dt><dd>{fmtDate(revision[field.key])||"—"}</dd></div>)}
        </dl>}
        <div className="tdt-pop-foot"><span className="tdt-spacer"/><button type="button" className="tdt-secondary small" onClick={onClose}>Done</button></div>
      </Popover>;
    }
    case "revComment":{
      const r=withLatest(value).find(x=>x.revision===pop.rev);if(!r)return null;
      return <Popover anchor={pop.anchor} width={320} title={`${revisionLabel(r.revision)} comment`} onClose={onClose}>
        {canEdit?<textarea className="tdt-pop-text" rows={4} value={r.comment} onChange={e=>mutate(v=>setRevision(v,r.revision,{comment:e.target.value}))}/>
          :<p className="tdt-more-body">{r.comment}</p>}
        <div className="tdt-pop-foot"><span className="tdt-spacer"/><button className="tdt-secondary small" onClick={onClose}>Done</button></div>
      </Popover>;
    }
    case "makes":
      return <FinalMakePicker key={item.id} anchor={pop.anchor} value={value.finalMake} tenderMakes={value.tenderMakes} proposedMakes={value.proposedMakes} onClose={onClose}
        onApply={finalMake=>{mutate(v=>({...v,finalMake}));onClose();}}/>;
    case "remarks":
      return <RemarksPopover anchor={pop.anchor} value={value.remarks} onClose={onClose} onApply={text=>{mutate(v=>({...v,remarks:text}));onClose();}} key={item.id}/>;
  }
}

function RevisionFooter({value,mutate,onClose}:{value:TdsItemInput;mutate:Mutate;onClose:()=>void}){
  const next=Math.max(-1,...value.revisions.map(r=>r.revision))+1;
  return <div className="tdt-pop-foot">
    {next<MAX_REVISIONS&&<button className="tdt-link" onClick={()=>mutate(addRevision)}><Plus size={13}/>Add {revisionLabel(next)}</button>}
    <span className="tdt-spacer"/><button className="tdt-secondary small" onClick={onClose}>Done</button>
  </div>;
}

function RemarksPopover({anchor,value,onApply,onClose}:{anchor:DOMRect;value:string;onApply:(text:string)=>void;onClose:()=>void}){
  const [text,setText]=useState(value);
  return <Popover anchor={anchor} width={320} title="Remarks" onClose={onClose}>
    <textarea className="tdt-pop-text" rows={4} value={text} onChange={e=>setText(e.target.value)} placeholder="Add remarks"/>
    <div className="tdt-pop-foot"><span className="tdt-spacer"/><button className="tdt-secondary small" onClick={onClose}>Cancel</button><button className="tdt-primary small" onClick={()=>onApply(text.trim())}>Apply</button></div>
  </Popover>;
}

/** Choose 1–2 makes from the tender list, or type one under "Others". */
function makeOptions(value:TdsItemInput){
  return [...new Set([...value.proposedMakes,...tenderMakeOptions(value.tenderMakes).flatMap(group=>group.makes)])];
}

function Editor({serviceOptions,projectId,editing,canEdit,onClose,onSaved,onDelete}:{serviceOptions:readonly string[];projectId:string;editing:{item:TdsItem|null;input:TdsItemInput};canEdit:boolean;onClose:()=>void;onSaved:(item:TdsItem,msg:string)=>void;onDelete?:()=>void}){
  const [form,setForm]=useState<TdsItemInput>(structuredClone(editing.input));
  const [busy,setBusy]=useState(false),[error,setError]=useState("");
  const isNew=!editing.item,readOnly=!canEdit;
  useEffect(()=>{const esc=(e:KeyboardEvent)=>{if(e.key==="Escape")onClose();};document.addEventListener("keydown",esc);return()=>document.removeEventListener("keydown",esc);},[onClose]);
  const set=(key:keyof TdsItemInput,value:unknown)=>setForm(f=>({...f,[key]:value}));
  const setRev=(n:number,patch:Partial<TdsRevision>)=>setForm(f=>setRevision(f,n,patch));
  const next=Math.max(-1,...form.revisions.map(r=>r.revision))+1;

  async function save(){
    setBusy(true);setError("");
    try{
      const result=isNew?await send(projectId,"POST",{projectId,item:form}):await send(projectId,"PATCH",{id:editing.item!.id,version:editing.item!.version,item:form});
      onSaved(result.item,isNew?"Submittal added":"Changes saved");
    }catch(e:any){setError(e.message);}finally{setBusy(false);}
  }

  return <div className="tdt-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)onClose();}}>
    <aside className="tdt-drawer" role="dialog" aria-modal="true" aria-label={isNew?"Add submittal":"Edit submittal"}>
      <div className="tdt-drawer-head">
        <div><p className="tdt-muted">{isNew?"New submittal":editing.item!.documentNo}</p><h2>{isNew?"Add submittal":editing.item!.description}</h2></div>
        <button onClick={onClose} aria-label="Close"><X size={18}/></button>
      </div>
      <div className="tdt-drawer-body">
        <fieldset disabled={readOnly||busy}>
          <div className="tdt-form">
            {TDS_FIELDS.filter(f=>f.key!=="sNo"&&f.key!=="proposedMakes").map(f=>{
              const v=form[f.key] as any;
              const wide=f.kind==="longtext"||f.kind==="makes"||f.key==="description";
              return <label key={f.key} className={wide?"wide":""}><span>{f.label}{f.required&&" *"}</span>
                {f.key==="service"?<ServicePicker value={String(v??"")} options={serviceOptions} label="Service" onChange={value=>set(f.key,value)}/>:f.kind==="select"?<select value={v??""} onChange={e=>set(f.key,e.target.value||null)}>{!f.required&&<option value="">—</option>}{(f.key==="installationPriority"?fixChoices(v):f.options!).map(o=><option key={o}>{o}</option>)}</select>
                :f.key==="finalMake"?<><input list="tds-final-make-options" maxLength={200} value={v??""} onChange={e=>set(f.key,e.target.value)}/><datalist id="tds-final-make-options">{makeOptions(form).map(make=><option key={make} value={make}/>)}</datalist></>
                :f.kind==="longtext"?<textarea rows={3} value={v??""} onChange={e=>set(f.key,e.target.value)}/>
                :<input type={f.kind==="number"?"number":"text"} min={f.kind==="number"?0:undefined} value={v??""} onChange={e=>set(f.key,f.kind==="number"?(e.target.value===""?null:Number(e.target.value)):e.target.value)}/>}
              </label>;
            })}
          </div>
          <div className="tdt-rev-head"><h3>Revisions</h3>{!readOnly&&next<MAX_REVISIONS&&<button type="button" className="tdt-link" onClick={()=>setForm(addRevision)}><Plus size={13}/>Add {revisionLabel(next)}</button>}</div>
          {withLatest(form).map(r=><div key={r.revision} className="tdt-rev">
            <strong>{revisionLabel(r.revision)}</strong>
            <label><span>Target date</span><input type="date" value={r.targetDate??""} onChange={e=>setRev(r.revision,{targetDate:e.target.value||null})}/></label>
            <label><span>Submission date</span><input type="date" max={today()} value={r.submissionDate??""} onChange={e=>setRev(r.revision,{submissionDate:e.target.value||null})}/></label>
            <label><span>Status</span><select value={r.status??""} onChange={e=>setRev(r.revision,{status:(e.target.value||null) as TdsStatus|null})}><option value="">{NOT_SUBMITTED}</option>{TDS_STATUSES.map(s=><option key={s}>{s}</option>)}</select></label>
            <label><span>Reply date</span><input type="date" max={today()} value={r.replyDate??""} onChange={e=>setRev(r.revision,{replyDate:e.target.value||null})}/></label>
            <label className="wide"><span>Comment</span><textarea rows={2} value={r.comment} onChange={e=>setRev(r.revision,{comment:e.target.value})}/></label>
            {!readOnly&&r.revision===next-1&&r.revision>0&&<button type="button" className="tdt-icon" aria-label={`Remove ${revisionLabel(r.revision)}`} onClick={()=>setForm(f=>({...f,revisions:f.revisions.filter(x=>x.revision!==r.revision)}))}><Trash2 size={14}/></button>}
          </div>)}
        </fieldset>
      </div>
      <div className="tdt-drawer-foot">
        {error&&<p className="tdt-error" role="alert">{error}</p>}
        {readOnly?<span className="tdt-muted">View only.</span>:<>
          {onDelete&&<button className="tdt-link tdt-delete" onClick={onDelete} disabled={busy}><Trash2 size={13}/>Delete submittal</button>}
          <span className="tdt-spacer"/>
          <button className="tdt-secondary" onClick={onClose} disabled={busy}>Cancel</button>
          <button className="tdt-primary" onClick={()=>void save()} disabled={busy}>{busy?"Saving…":isNew?"Add submittal":"Save changes"}</button>
        </>}
      </div>
    </aside>
  </div>;
}

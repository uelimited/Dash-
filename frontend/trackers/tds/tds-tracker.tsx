"use client";
import {useCallback,useEffect,useMemo,useRef,useState,type ReactNode} from "react";
import {ArrowLeft,Plus,Search,X,Trash2,RotateCcw,Pencil,ChevronDown,MessageSquarePlus,Check,Save} from "lucide-react";
import {useAuth} from "@/components/auth-provider";
import {TDS_FIELDS,TDS_SERVICES,TDS_STATUSES,NOT_SUBMITTED,INSTALLATION_PRIORITIES,PRIORITIES,MAX_REVISIONS,MAX_PROPOSED_MAKES,
  latestRevision,latestStatus,countItems,revisionLabel,newRevision,emptyItem,tenderMakeOptions,
  type TdsItem,type TdsItemInput,type TdsPayload,type TdsRevision,type TdsStatus} from "./schema";
import {today,fmtDate,same,request,MoreContext,Clamp,DatePick,Stat,Drop,Pick,Popover,Confirm} from "../shared/sheet-ui";
import "../shared/sheet.css";

const API="/api/trackers/tds";
const statusClass=(s:string|null)=>!s?"none":s==="Approved"?"ok":s==="Approved with Comments"?"okc":s==="Under Review"?"review":"bad";
const toInput=(i:TdsItem):TdsItemInput=>{const {id:_i,projectId:_p,position:_o,version:_v,...rest}=i;return structuredClone(rest);};

type Filters={search:string;service:string;status:string;fix:string;priority:string;overdue:boolean};
const noFilters:Filters={search:"",service:"",status:"",fix:"",priority:"",overdue:false};
type PopKind="fix"|"priority"|"status"|"comment"|"makes"|"remarks";
type Pop={kind:PopKind;itemId:string;anchor:DOMRect};
type Mutate=(change:(v:TdsItemInput)=>TdsItemInput)=>void;

const send=(method:string,body:unknown)=>request(API,method,body);

/** Returns the revisions with the latest one guaranteed to exist (R0 for a brand-new item). */
const withLatest=(v:TdsItemInput)=>v.revisions.length?v.revisions:[newRevision(0)];
const setRevision=(v:TdsItemInput,n:number,patch:Partial<TdsRevision>):TdsItemInput=>({...v,revisions:withLatest(v).map(r=>r.revision===n?{...r,...patch}:r)});
const addRevision=(v:TdsItemInput):TdsItemInput=>{const next=Math.max(-1,...v.revisions.map(r=>r.revision))+1;return next>=MAX_REVISIONS?v:{...v,revisions:[...v.revisions,newRevision(next)]};};

/** TDS tracker for one dashboard project (shown under Trackers → TDS). */
export default function TdsTracker({projectId,onBack}:{projectId:string;onBack?:()=>void}){
  const {canEdit}=useAuth();
  const [data,setData]=useState<TdsPayload|null>(null);
  const [error,setError]=useState("");
  const [filters,setFilters]=useState<Filters>(noFilters);
  const [drafts,setDrafts]=useState<Record<string,TdsItemInput>>({});
  const [saving,setSaving]=useState(false);
  const [pop,setPop]=useState<Pop|null>(null);
  const [editing,setEditing]=useState<{item:TdsItem|null;input:TdsItemInput}|null>(null);
  const [deleting,setDeleting]=useState<TdsItem|null>(null);
  const [message,setMessage]=useState("");
  const [more,setMore]=useState<{anchor:DOMRect;title:string;body:ReactNode}|null>(null);
  const sheet=useRef<HTMLDivElement>(null);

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
  const rows=useMemo(()=>items.map(item=>({item,v:drafts[item.id]??toInput(item)})),[items,drafts]);
  const asOf=today();
  const isOverdue=(v:TdsItemInput)=>{const r=latestRevision(v);return !!r?.targetDate&&r.targetDate<asOf&&!r.submissionDate&&!r.status;};
  const counts=useMemo(()=>countItems(rows.map(r=>r.v)),[rows]);
  const overdueCount=rows.filter(r=>isOverdue(r.v)).length;
  const shown=rows.filter(({v})=>{
    const s=latestStatus(v),q=filters.search.trim().toLowerCase();
    return (!filters.service||v.service===filters.service)
      &&(!filters.status||(filters.status===NOT_SUBMITTED?!s:s===filters.status))
      &&(!filters.fix||v.installationPriority===filters.fix)
      &&(!filters.priority||v.priority===filters.priority)
      &&(!filters.overdue||isOverdue(v))
      &&(!q||[v.documentNo,v.description,v.tenderMakes,...v.proposedMakes,v.remarks,...v.revisions.map(r=>r.comment)].join(" ").toLowerCase().includes(q));
  });
  const filtered=!same(filters,noFilters);
  const toggle=(key:"status"|"fix"|"priority",value:string)=>setFilters(f=>({...f,[key]:f[key]===value?"":value}));

  function mutate(item:TdsItem):Mutate{
    return change=>setDrafts(d=>{
      const original=toInput(item),next=change(structuredClone(d[item.id]??original)),copy={...d};
      if(same(next,original))delete copy[item.id];else copy[item.id]=next;
      return copy;
    });
  }
  function openPop(kind:PopKind,item:TdsItem,el:HTMLElement){
    setPop(p=>p&&p.kind===kind&&p.itemId===item.id?null:{kind,itemId:item.id,anchor:el.getBoundingClientRect()});
  }
  function upsert(list:TdsItem[]){
    setData(d=>d&&({...d,items:list.reduce((acc,item)=>acc.some(x=>x.id===item.id)?acc.map(x=>x.id===item.id?item:x):[...acc,item],d.items)}));
  }
  async function saveAll(){
    if(!dirty)return;
    setSaving(true);setError("");
    try{
      const changes=Object.entries(drafts).map(([id,item])=>({id,version:items.find(i=>i.id===id)!.version,item}));
      const result=await send("PUT",{changes});
      upsert(result.items);setDrafts({});setMessage(`${result.items.length} ${result.items.length===1?"row":"rows"} saved`);
    }catch(e:any){setError(e.message);}finally{setSaving(false);}
  }
  const showMore=useCallback((anchor:DOMRect,title:string,body:ReactNode)=>setMore({anchor,title,body}),[]);

  if(error&&!data)return <div className="tdt-page"><div className="tdt-alert">{error}<button onClick={()=>void load()}>Retry</button></div></div>;
  if(!data)return <div className="tdt-page"><p className="tdt-muted">Loading TDS tracker…</p></div>;

  const popRow=pop&&rows.find(r=>r.item.id===pop.itemId);
  const dirtyField=(item:TdsItem,v:TdsItemInput,pick:(x:TdsItemInput)=>unknown)=>drafts[item.id]&&!same(pick(v),pick(toInput(item)))?" tdt-dirty":"";
  const trigger=(kind:PopKind,item:TdsItem,label:string)=>({"data-pop-trigger":"",onClick:(e:React.MouseEvent<HTMLElement>)=>openPop(kind,item,e.currentTarget),"aria-label":label,"aria-expanded":pop?.kind===kind&&pop.itemId===item.id});

  return <MoreContext.Provider value={showMore}><div className="tdt-page">
    <div className="tdt-head">
      <div>
        {onBack&&<button className="tdt-back" onClick={onBack}><ArrowLeft size={14}/>All trackers</button>}
        <p className="tdt-muted">Material Approval Submittal (MAS) · {items.length} items</p>
      </div>
      {canEdit&&data.project&&<button className="tdt-primary" onClick={()=>setEditing({item:null,input:emptyItem()})}><Plus size={15}/>Add submittal</button>}
    </div>

    {error&&<div className="tdt-alert" role="alert">{error}<button onClick={()=>setError("")} aria-label="Dismiss"><X size={14}/></button></div>}
    {message&&<div className="tdt-toast" role="status">{message}</div>}

    {!items.length?<section className="tdt-card tdt-empty">
      <h2>No TDS items yet</h2>
      <p>Use <b>Add submittal</b>, or import the MAS Excel tracker from the Dash folder:</p>
      <code>npm run tracker:tds:import -- "C:\path\to\TDS_Tracker_MAS_Format.xlsx" --project "{data.project?.code}"</code>
    </section>:<>
      <section className="tdt-stats" aria-label="Summary">
        <Stat label="Total items" value={counts.total} tone="total" onClick={()=>setFilters(noFilters)}/>
        <Stat label="Submitted" value={counts.submitted} tone="sub"/>
        <Stat label="Approved" value={counts.byStatus["Approved"]} tone="ok" active={filters.status==="Approved"} onClick={()=>toggle("status","Approved")}/>
        <Stat label="Approved with comments" value={counts.byStatus["Approved with Comments"]} tone="okc" active={filters.status==="Approved with Comments"} onClick={()=>toggle("status","Approved with Comments")}/>
        <Stat label="Under review" value={counts.byStatus["Under Review"]} tone="review" active={filters.status==="Under Review"} onClick={()=>toggle("status","Under Review")}/>
        <Stat label="Rejected" value={counts.byStatus["Rejected"]} tone="bad" active={filters.status==="Rejected"} onClick={()=>toggle("status","Rejected")}/>
        <Stat label="Not submitted" value={counts.notSubmitted} tone="not" active={filters.status===NOT_SUBMITTED} onClick={()=>toggle("status",NOT_SUBMITTED)}/>
        <span className="tdt-stat-gap"/>
        {INSTALLATION_PRIORITIES.map((f,i)=><Stat key={f} label={f} value={counts.byFix[f]} tone={`f${i+1}`} active={filters.fix===f} onClick={()=>toggle("fix",f)}/>)}
        <span className="tdt-stat-gap"/>
        {PRIORITIES.map(p=><Stat key={p} label={`Priority ${p}`} value={counts.byPriority[p]} tone={`p${p}`} active={filters.priority===p} onClick={()=>toggle("priority",p)}/>)}
      </section>

      <section className="tdt-card">
        <div className="tdt-filters">
          <label className="tdt-search"><Search size={14}/><input value={filters.search} onChange={e=>setFilters(f=>({...f,search:e.target.value}))} placeholder="Search document no., description, makes, comments"/></label>
          <Pick label="Service" value={filters.service} options={TDS_SERVICES} onChange={v=>setFilters(f=>({...f,service:v}))}/>
          <Pick label="Latest status" value={filters.status} options={[NOT_SUBMITTED,...TDS_STATUSES]} onChange={v=>setFilters(f=>({...f,status:v}))}/>
          <Pick label="Installation" value={filters.fix} options={INSTALLATION_PRIORITIES} onChange={v=>setFilters(f=>({...f,fix:v}))}/>
          <Pick label="Priority" value={filters.priority} options={PRIORITIES} onChange={v=>setFilters(f=>({...f,priority:v}))}/>
          {overdueCount>0&&<button className={`tdt-chip warn ${filters.overdue?"on":""}`} onClick={()=>setFilters(f=>({...f,overdue:!f.overdue}))}>{overdueCount} past target date</button>}
          {filtered&&<button className="tdt-link" onClick={()=>setFilters(noFilters)}><RotateCcw size={13}/>Clear</button>}
          <span className="tdt-muted tdt-count">{shown.length} of {items.length}</span>
        </div>
        <div className="tdt-sheet-wrap" ref={sheet}>
          <table className="tdt-sheet">
            <thead><tr>
              <th className="tdt-c-sno tdt-sticky">S. No.</th><th className="tdt-c-svc tdt-sticky">Service</th><th className="tdt-c-desc tdt-sticky">Description</th>
              <th className="tdt-c-doc">Document No.</th><th>Quantity</th><th>Unit</th><th className="tdt-c-makes">Tender Makes</th><th className="tdt-c-makes">Proposed Makes</th>
              <th>Installation Priority</th><th>Priority</th><th className="tdt-c-status">Latest Status</th><th className="tdt-c-dates">Target Date</th><th className="tdt-c-dates">Latest Submission Date</th>
              <th className="tdt-c-comment">Comment</th><th>Total Lead Time (Days)</th><th className="tdt-c-comment">Remarks</th>
            </tr></thead>
            <tbody>
              {shown.map(({item,v})=>{
                const s=latestStatus(v),late=isOverdue(v),comments=withLatest(v).filter(r=>r.comment);
                return <tr key={item.id} className={`${late?"tdt-late":""}${drafts[item.id]?" tdt-row-dirty":""}`}>
                  <td className="tdt-c-sno tdt-sticky"><div className="tdt-sno"><span>{v.sNo??""}</span>{canEdit&&<span className="tdt-row-actions">
                    <button onClick={()=>setEditing({item,input:v})} aria-label={`Edit ${v.documentNo}`} title="Edit"><Pencil size={12}/></button>
                    <button className="del" onClick={()=>setDeleting(item)} aria-label={`Delete ${v.documentNo}`} title="Delete"><Trash2 size={12}/></button></span>}</div></td>
                  <td className="tdt-c-svc tdt-sticky"><span className="tdt-svc">{v.service}</span></td>
                  <td className="tdt-c-desc tdt-sticky"><Clamp title={v.documentNo}>{v.description}</Clamp></td>
                  <td className="tdt-c-doc tdt-mono">{v.documentNo}</td>
                  <td className="tdt-c-qty tdt-num"><Clamp title="Quantity" lines={2}>{v.quantity}</Clamp></td><td>{v.unit}</td>
                  <td className="tdt-c-makes tdt-pre"><Clamp title="Tender makes">{v.tenderMakes}</Clamp></td>
                  <td className={`tdt-c-makes tdt-edit${dirtyField(item,v,x=>x.proposedMakes)}`}>
                    {canEdit?<button className="tdt-cellbtn" {...trigger("makes",item,`Choose proposed makes for ${v.documentNo}`)}><Makes list={v.proposedMakes}/></button>:<Makes list={v.proposedMakes}/>}
                  </td>
                  <td className={`tdt-edit${dirtyField(item,v,x=>x.installationPriority)}`}><Drop canEdit={canEdit} props={trigger("fix",item,`Set installation priority for ${v.documentNo}`)}>{v.installationPriority??<span className="tdt-zero">—</span>}</Drop></td>
                  <td className={`tdt-edit${dirtyField(item,v,x=>x.priority)}`}><Drop canEdit={canEdit} props={trigger("priority",item,`Set priority for ${v.documentNo}`)}>{v.priority?<span className={`tdt-prio p${v.priority}`}>{v.priority}</span>:<span className="tdt-zero">—</span>}</Drop></td>
                  <td className={`tdt-edit${dirtyField(item,v,x=>latestStatus(x))}`}><Drop canEdit={canEdit} props={trigger("status",item,`Set latest status for ${v.documentNo}`)}><Status value={s}/></Drop></td>
                  {(["targetDate","submissionDate"] as const).map(key=>{
                    const list=withLatest(v).filter(r=>r[key]),last=list.at(-1)?.revision;
                    return <td key={key} className={`tdt-c-dates tdt-edit${dirtyField(item,v,x=>x.revisions.map(r=>r[key]))}`}>
                      <div className="tdt-iconcell">
                        <RevList list={list.map(r=>({n:r.revision,text:fmtDate(r[key]),old:r.revision!==last,late:key==="targetDate"&&late&&r.revision===last}))}/>
                        {canEdit&&<DatePick label={`${key==="targetDate"?"Set target date":"Set submission date"} for ${v.documentNo}`} onPick={date=>mutate(item)(x=>applyDate(x,toInput(item),key,date))}/>}
                      </div></td>;
                  })}
                  <td className={`tdt-c-comment tdt-edit${dirtyField(item,v,x=>x.revisions.map(r=>r.comment))}`}>
                    <div className="tdt-iconcell">
                      <Clamp title="Comments"><RevList list={comments.map(r=>({n:r.revision,text:r.comment}))}/></Clamp>
                      {canEdit&&<button className="tdt-cellicon" {...trigger("comment",item,`Comments for ${v.documentNo}`)}><MessageSquarePlus size={14}/></button>}
                    </div></td>
                  <td className="tdt-num">{v.leadTimeDays??""}</td>
                  <td className={`tdt-c-comment tdt-edit${dirtyField(item,v,x=>x.remarks)}`}>
                    <div className="tdt-iconcell">
                      <Clamp title="Remarks">{v.remarks?<span className="tdt-pre">{v.remarks}</span>:<span className="tdt-zero">—</span>}</Clamp>
                      {canEdit&&<button className="tdt-cellicon" {...trigger("remarks",item,`Edit remarks for ${v.documentNo}`)}><Pencil size={13}/></button>}
                    </div></td>
                </tr>;
              })}
            </tbody>
          </table>
          {!shown.length&&<div className="tdt-none">No submittals match these filters.</div>}
        </div>
      </section>
    </>}

    {dirty>0&&<div className="tdt-savebar" role="region" aria-label="Unsaved changes">
      <span><b>{dirty}</b> {dirty===1?"row has":"rows have"} unsaved changes</span>
      <button className="tdt-secondary" disabled={saving} onClick={()=>{setDrafts({});setPop(null);}}><X size={14}/>Don&apos;t save</button>
      <button className="tdt-primary" disabled={saving} onClick={()=>void saveAll()}><Save size={14}/>{saving?"Saving…":"Save"}</button>
    </div>}

    {pop&&popRow&&<CellPopover pop={pop} item={popRow.item} value={popRow.v} mutate={mutate(popRow.item)} onClose={()=>setPop(null)}/>}

    {deleting&&<Confirm title={`Delete ${deleting.documentNo}?`} text={`“${deleting.description}” and all its revisions will be removed. This cannot be undone.`}
      onCancel={()=>setDeleting(null)} onConfirm={async()=>{
        await send("DELETE",{id:deleting.id,version:deleting.version});
        setData(d=>d&&({...d,items:d.items.filter(x=>x.id!==deleting.id)}));
        setDrafts(d=>{const c={...d};delete c[deleting.id];return c;});
        setDeleting(null);setMessage("Submittal deleted");
      }}/>}

    {more&&<Popover anchor={more.anchor} width={400} title={more.title} onClose={()=>setMore(null)}><div className="tdt-more-body">{more.body}</div></Popover>}

    {editing&&data.project&&<Editor projectId={data.project.id} editing={editing} canEdit={canEdit} onClose={()=>setEditing(null)}
      onSaved={(item,msg)=>{upsert([item]);setDrafts(d=>{const c={...d};delete c[item.id];return c;});setEditing(null);setMessage(msg);}}/>}
  </div></MoreContext.Provider>;
}

/**
 * Picking a date never overwrites a saved one: if the latest revision already has this date,
 * the new date starts the next revision (R0 → R1 → R2). Revisions added in the current unsaved
 * edit, or a latest revision without this date yet, are filled in place.
 */
function applyDate(v:TdsItemInput,original:TdsItemInput,key:"targetDate"|"submissionDate",date:string):TdsItemInput{
  const current={...v,revisions:withLatest(v)},latest=latestRevision(current)!;
  const savedMax=Math.max(-1,...original.revisions.map(r=>r.revision));
  if(latest.revision>savedMax||!latest[key])return setRevision(current,latest.revision,{[key]:date});
  if(latest[key]===date)return v;
  const next=addRevision(current);
  return next===current?setRevision(current,latest.revision,{[key]:date}):setRevision(next,latest.revision+1,{[key]:date});
}

function Status({value}:{value:TdsStatus|null}){return <span className={`tdt-status ${statusClass(value)}`}>{value??NOT_SUBMITTED}</span>;}
function Makes({list}:{list:string[]}){return list.length?<span className="tdt-makes">{list.map(m=><span key={m}>{m}</span>)}</span>:<span className="tdt-add">Select makes</span>;}
function RevList({list}:{list:{n:number;text:string;late?:boolean;old?:boolean}[]}){
  return list.length?<ul className="tdt-revlist">{list.map(r=><li key={r.n} className={`${r.late?"late":""}${r.old?" old":""}`}><b>{revisionLabel(r.n)}</b><span>{r.text}</span></li>)}</ul>:<span className="tdt-zero">—</span>;
}
function CellPopover({pop,item,value,mutate,onClose}:{pop:Pop;item:TdsItem;value:TdsItemInput;mutate:Mutate;onClose:()=>void}){
  const latest=latestRevision(value)?.revision??0;
  const menu=(title:string,options:readonly (string|null)[],current:string|null,apply:(o:string|null)=>void,label=(o:string|null)=>o??"—")=>
    <Popover anchor={pop.anchor} width={210} title={title} onClose={onClose}>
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
    case "makes":
      return <MakesPopover anchor={pop.anchor} tender={value.tenderMakes} value={value.proposedMakes} onClose={onClose} onApply={list=>{mutate(v=>({...v,proposedMakes:list}));onClose();}}/>;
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
function MakesPopover({anchor,tender,value,onApply,onClose}:{anchor:DOMRect;tender:string;value:string[];onApply:(list:string[])=>void;onClose:()=>void}){
  const groups=useMemo(()=>tenderMakeOptions(tender),[tender]);
  const known=new Set(groups.flatMap(g=>g.makes));
  const [picked,setPicked]=useState(value.filter(v=>known.has(v)));
  const initialOther=value.find(v=>!known.has(v))??"";
  const [otherOn,setOtherOn]=useState(!!initialOther),[other,setOther]=useState(initialOther);
  const count=picked.length+(otherOn?1:0),full=count>=MAX_PROPOSED_MAKES;
  const valid=count>=1&&(!otherOn||!!other.trim());
  const flip=(m:string)=>setPicked(p=>p.includes(m)?p.filter(x=>x!==m):full?p:[...p,m]);
  return <Popover anchor={anchor} width={330} title="Proposed makes" onClose={onClose}>
    <p className="tdt-pop-hint">Choose 1 or {MAX_PROPOSED_MAKES} makes · {count} selected</p>
    <div className="tdt-makes-list">
      {!groups.length&&<p className="tdt-pop-hint">No makes listed in Tender Makes. Use Others.</p>}
      {groups.map((g,i)=><div key={i} className="tdt-makes-group">{g.label&&<div className="tdt-makes-label">{g.label}</div>}
        {g.makes.map(m=>{const on=picked.includes(m);return <label key={m} className={!on&&full?"off":""}><input type="checkbox" checked={on} disabled={!on&&full} onChange={()=>flip(m)}/>{m}</label>;})}
      </div>)}
      <div className="tdt-makes-group"><label className={!otherOn&&full?"off":""}><input type="checkbox" checked={otherOn} disabled={!otherOn&&full} onChange={()=>setOtherOn(o=>!o)}/>Others</label>
        {otherOn&&<input className="tdt-other" value={other} onChange={e=>setOther(e.target.value)} placeholder="Type make name" maxLength={200} autoFocus/>}</div>
    </div>
    <div className="tdt-pop-foot"><span className="tdt-spacer"/><button className="tdt-secondary small" onClick={onClose}>Cancel</button>
      <button className="tdt-primary small" disabled={!valid} onClick={()=>onApply([...picked,...(otherOn?[other.trim()]:[])])}>Apply</button></div>
  </Popover>;
}

function Editor({projectId,editing,canEdit,onClose,onSaved}:{projectId:string;editing:{item:TdsItem|null;input:TdsItemInput};canEdit:boolean;onClose:()=>void;onSaved:(item:TdsItem,msg:string)=>void}){
  const [form,setForm]=useState<TdsItemInput>(structuredClone(editing.input));
  const [busy,setBusy]=useState(false),[error,setError]=useState(""),[makes,setMakes]=useState<DOMRect|null>(null);
  const isNew=!editing.item,readOnly=!canEdit;
  useEffect(()=>{const esc=(e:KeyboardEvent)=>{if(e.key==="Escape")onClose();};document.addEventListener("keydown",esc);return()=>document.removeEventListener("keydown",esc);},[onClose]);
  const set=(key:keyof TdsItemInput,value:unknown)=>setForm(f=>({...f,[key]:value}));
  const setRev=(n:number,patch:Partial<TdsRevision>)=>setForm(f=>setRevision(f,n,patch));
  const next=Math.max(-1,...form.revisions.map(r=>r.revision))+1;

  async function save(){
    setBusy(true);setError("");
    try{
      const result=isNew?await send("POST",{projectId,item:form}):await send("PATCH",{id:editing.item!.id,version:editing.item!.version,item:form});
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
            {TDS_FIELDS.map(f=>{
              const v=form[f.key] as any;
              const wide=f.kind==="longtext"||f.kind==="makes"||f.key==="description";
              if(f.kind==="makes")return <div key={f.key} className="tdt-field wide"><span>{f.label}</span>
                <button type="button" className="tdt-makes-field" data-pop-trigger onClick={e=>setMakes(m=>m?null:e.currentTarget.getBoundingClientRect())}><Makes list={form.proposedMakes}/><ChevronDown size={14}/></button></div>;
              return <label key={f.key} className={wide?"wide":""}><span>{f.label}{f.required&&" *"}</span>
                {f.kind==="select"?<select value={v??""} onChange={e=>set(f.key,e.target.value||null)}>{!f.required&&<option value="">—</option>}{f.options!.map(o=><option key={o}>{o}</option>)}</select>
                :f.kind==="longtext"?<textarea rows={3} value={v??""} onChange={e=>set(f.key,e.target.value)}/>
                :<input type={f.kind==="number"?"number":"text"} min={f.kind==="number"?0:undefined} value={v??""} onChange={e=>set(f.key,f.kind==="number"?(e.target.value===""?null:Number(e.target.value)):e.target.value)}/>}
              </label>;
            })}
          </div>
          <div className="tdt-rev-head"><h3>Revisions</h3>{!readOnly&&next<MAX_REVISIONS&&<button type="button" className="tdt-link" onClick={()=>setForm(addRevision)}><Plus size={13}/>Add {revisionLabel(next)}</button>}</div>
          {withLatest(form).map(r=><div key={r.revision} className="tdt-rev">
            <strong>{revisionLabel(r.revision)}</strong>
            <label><span>Target date</span><input type="date" value={r.targetDate??""} onChange={e=>setRev(r.revision,{targetDate:e.target.value||null})}/></label>
            <label><span>Submission date</span><input type="date" value={r.submissionDate??""} onChange={e=>setRev(r.revision,{submissionDate:e.target.value||null})}/></label>
            <label><span>Status</span><select value={r.status??""} onChange={e=>setRev(r.revision,{status:(e.target.value||null) as TdsStatus|null})}><option value="">{NOT_SUBMITTED}</option>{TDS_STATUSES.map(s=><option key={s}>{s}</option>)}</select></label>
            <label><span>Reply date</span><input type="date" value={r.replyDate??""} onChange={e=>setRev(r.revision,{replyDate:e.target.value||null})}/></label>
            <label className="wide"><span>Comment</span><textarea rows={2} value={r.comment} onChange={e=>setRev(r.revision,{comment:e.target.value})}/></label>
            {!readOnly&&r.revision===next-1&&r.revision>0&&<button type="button" className="tdt-icon" aria-label={`Remove ${revisionLabel(r.revision)}`} onClick={()=>setForm(f=>({...f,revisions:f.revisions.filter(x=>x.revision!==r.revision)}))}><Trash2 size={14}/></button>}
          </div>)}
        </fieldset>
      </div>
      <div className="tdt-drawer-foot">
        {error&&<p className="tdt-error" role="alert">{error}</p>}
        {readOnly?<span className="tdt-muted">View only.</span>:<>
          <span className="tdt-spacer"/>
          <button className="tdt-secondary" onClick={onClose} disabled={busy}>Cancel</button>
          <button className="tdt-primary" onClick={()=>void save()} disabled={busy}>{busy?"Saving…":isNew?"Add submittal":"Save changes"}</button>
        </>}
      </div>
    </aside>
    {makes&&<MakesPopover anchor={makes} tender={form.tenderMakes} value={form.proposedMakes} onClose={()=>setMakes(null)} onApply={list=>{set("proposedMakes",list);setMakes(null);}}/>}
  </div>;
}

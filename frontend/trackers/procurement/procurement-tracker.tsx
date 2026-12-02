"use client";
import {useCallback,useEffect,useMemo,useRef,useState,type ReactNode} from "react";
import {ArrowLeft,Plus,Search,X,Trash2,RotateCcw,Pencil,Check,Save,Truck,Table2} from "lucide-react";
import {useAuth} from "@/components/auth-provider";
import {tenderMakeOptions} from "../tds/schema";
import {PROC_FIELDS,PROC_SECTIONS,PROC_SERVICES,FIXES,STAGES,MAX_LOTS,MILESTONES,fieldOf,lotLabel,newLot,emptyItem,countItems,
  orderBasis,totalDelivered,balanceQty,deliveryPct,expectedDelivery,stageOf,poOverdue,lotOverdue,deliveryOverdue,
  type ProcItem,type ProcItemInput,type ProcPayload,type ProcFieldKey,type ProcLot,type Stage,type TdsLink} from "./schema";
import {today,fmtDate,same,request,MoreContext,Clamp,Stat,Drop,Pick,Popover,Confirm} from "../shared/sheet-ui";
import "../shared/sheet.css";
import "./procurement-tracker.css";

const API="/api/trackers/procurement";
const send=(method:string,body:unknown)=>request(API,method,body);
const toInput=(i:ProcItem):ProcItemInput=>{const {id:_i,projectId:_p,position:_o,version:_v,...rest}=i;return structuredClone(rest);};
const qtyFmt=new Intl.NumberFormat("en-IN",{maximumFractionDigits:3});
const moneyFmt=new Intl.NumberFormat("en-IN",{maximumFractionDigits:0});
const fmtQty=(n:number|null)=>n===null?"":qtyFmt.format(n);
const fmtMoney=(n:number|null)=>n===null?"":`₹${moneyFmt.format(n)}`;
/** ₹ in lakh / crore for the summary chip. */
const fmtShort=(n:number)=>n>=1e7?`₹${(n/1e7).toFixed(2)} Cr`:n>=1e5?`₹${(n/1e5).toFixed(2)} L`:`₹${moneyFmt.format(n)}`;
const stageTone=(s:Stage)=>`s${STAGES.indexOf(s)}`;
const tdsTone=(s:string|null)=>!s?"none":s==="Approved"?"ok":s==="Approved with Comments"?"okc":s==="Under Review"?"review":"bad";

type Filters={search:string;service:string;stage:string;fix:string;poLate:boolean;deliveryLate:boolean};
const noFilters:Filters={search:"",service:"",stage:"",fix:"",poLate:false,deliveryLate:false};
type PopKind=ProcFieldKey|"lots"|"finalMake";
type Pop={kind:PopKind;itemId:string;anchor:DOMRect};
type Mutate=(change:(v:ProcItemInput)=>ProcItemInput)=>void;
type Row={item:ProcItem;v:ProcItemInput};

const setLot=(v:ProcItemInput,n:number,patch:Partial<ProcLot>):ProcItemInput=>({...v,lots:v.lots.map(l=>l.lot===n?{...l,...patch}:l)});
const addLot=(v:ProcItemInput):ProcItemInput=>{const next=Math.max(0,...v.lots.map(l=>l.lot))+1;return next>MAX_LOTS?v:{...v,lots:[...v.lots,newLot(next)]};};
const removeLastLot=(v:ProcItemInput):ProcItemInput=>({...v,lots:v.lots.slice(0,-1)});

/** Procurement & Delivery tracker for one dashboard project (Trackers → Procurement). */
export default function ProcurementTracker({projectId,onBack}:{projectId:string;onBack?:()=>void}){
  const {canEdit}=useAuth();
  const [data,setData]=useState<ProcPayload|null>(null);
  const [error,setError]=useState("");
  const [filters,setFilters]=useState<Filters>(noFilters);
  const [drafts,setDrafts]=useState<Record<string,ProcItemInput>>({});
  const [saving,setSaving]=useState(false);
  const [pop,setPop]=useState<Pop|null>(null);
  const [editing,setEditing]=useState<{item:ProcItem|null;input:ProcItemInput}|null>(null);
  const [deleting,setDeleting]=useState<ProcItem|null>(null);
  const [message,setMessage]=useState("");
  const [more,setMore]=useState<{anchor:DOMRect;title:string;body:ReactNode}|null>(null);
  const [summary,setSummary]=useState(false);
  const sheet=useRef<HTMLDivElement>(null);

  const load=useCallback(async()=>{
    setError("");
    try{
      const res=await fetch(`${API}?project=${encodeURIComponent(projectId)}`,{cache:"no-store",credentials:"same-origin"});
      const body=await res.json();
      if(!res.ok)throw new Error(body.error||"Procurement tracker could not be loaded.");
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
  const tds=data?.tds??{};
  const rows=useMemo<Row[]>(()=>items.map(item=>({item,v:drafts[item.id]??toInput(item)})),[items,drafts]);
  const asOf=today();
  const counts=useMemo(()=>countItems(rows.map(r=>r.v),asOf),[rows,asOf]);
  const shown=rows.filter(({v})=>{
    const q=filters.search.trim().toLowerCase();
    return (!filters.service||v.service===filters.service)
      &&(!filters.stage||stageOf(v)===filters.stage)
      &&(!filters.fix||v.installationPriority===filters.fix)
      &&(!filters.poLate||poOverdue(v,asOf))
      &&(!filters.deliveryLate||deliveryOverdue(v,asOf))
      &&(!q||[v.documentNo,v.description,v.tenderMakes,v.finalMake,v.vendor,v.poNo,v.indentNo,v.remarks,...v.lots.map(l=>l.dcNo)].join(" ").toLowerCase().includes(q));
  });
  const filtered=!same(filters,noFilters);
  const toggle=<K extends keyof Filters>(key:K,value:Filters[K])=>setFilters(f=>({...f,[key]:f[key]===value?noFilters[key]:value}));

  function mutate(item:ProcItem):Mutate{
    return change=>setDrafts(d=>{
      const original=toInput(item),next=change(structuredClone(d[item.id]??original)),copy={...d};
      if(same(next,original))delete copy[item.id];else copy[item.id]=next;
      return copy;
    });
  }
  function upsert(list:ProcItem[]){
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
  if(!data)return <div className="tdt-page"><p className="tdt-muted">Loading procurement tracker…</p></div>;

  const popRow=pop&&rows.find(r=>r.item.id===pop.itemId);
  const dirtyCls=(r:Row,pick:(x:ProcItemInput)=>unknown)=>drafts[r.item.id]&&!same(pick(r.v),pick(toInput(r.item)))?" tdt-dirty":"";
  const trigger=(kind:PopKind,item:ProcItem,label:string)=>({"data-pop-trigger":"",onClick:(e:React.MouseEvent<HTMLElement>)=>{const el=e.currentTarget;setPop(p=>p&&p.kind===kind&&p.itemId===item.id?null:{kind,itemId:item.id,anchor:el.getBoundingClientRect()});},"aria-label":label,"aria-expanded":pop?.kind===kind&&pop.itemId===item.id});
  const none=<span className="tdt-zero">—</span>;

  /** Editable cell for a plain field: click opens the matching editor popover. */
  const field=(r:Row,key:ProcFieldKey,display:ReactNode,cls="")=>{
    const f=fieldOf(key),shownValue=display===""||display===null||display===undefined?none:display;
    return <td key={key} className={`${cls} tdt-edit${dirtyCls(r,x=>x[key])}`}>
      {!canEdit?shownValue:f.kind==="select"?<Drop canEdit props={trigger(key,r.item,`Set ${f.label} for ${r.v.documentNo}`)}>{shownValue}</Drop>
        :<button className="tdt-cellbtn" {...trigger(key,r.item,`Edit ${f.label} for ${r.v.documentNo}`)}>{shownValue}</button>}
    </td>;
  };

  // Column groups mirror the Excel tracker. Each column renders its own <td>.
  const columns:{group:string;label:string;cls?:string;cell:(r:Row)=>ReactNode}[]=[
    {group:"Material",label:"Document No.",cls:"tdt-c-doc",cell:r=><td key="doc" className="tdt-c-doc tdt-mono">{r.v.documentNo}</td>},
    {group:"Material",label:"Priority",cls:"prt-c-fix",cell:r=>field(r,"installationPriority",r.v.installationPriority&&<span className={`prt-fix f${FIXES.indexOf(r.v.installationPriority as typeof FIXES[number])+1}`}>{r.v.installationPriority}</span>)},
    {group:"Material",label:"BOQ Qty",cls:"tdt-c-qty",cell:r=><td key="boq" className="tdt-c-qty tdt-num"><Clamp title="BOQ Qty" lines={2}>{r.v.boqQty}</Clamp></td>},
    {group:"Material",label:"Unit",cell:r=><td key="unit">{r.v.unit}</td>},
    {group:"Material",label:"Tender Makes",cls:"tdt-c-makes",cell:r=><td key="tm" className="tdt-c-makes tdt-pre"><Clamp title="Tender makes">{r.v.tenderMakes}</Clamp></td>},
    {group:"Material",label:"Final Make",cls:"prt-c-make",cell:r=>{
      const link=tds[r.v.documentNo],display=r.v.finalMake?<span className="prt-make">{r.v.finalMake}</span>:link?.makes.length?<span className="tdt-add" title="Proposed in TDS">TDS: {link.makes.join(" / ")}</span>:canEdit?<span className="tdt-add">Select make</span>:none;
      return <td key="fm" className={`prt-c-make tdt-edit${dirtyCls(r,x=>x.finalMake)}`}>{canEdit?<button className="tdt-cellbtn" {...trigger("finalMake",r.item,`Choose final make for ${r.v.documentNo}`)}>{display}</button>:display}</td>;
    }},
    {group:"Material",label:"Vendor / Supplier",cls:"prt-c-vendor",cell:r=>field(r,"vendor",r.v.vendor,"prt-c-vendor")},
    {group:"Material",label:"TDS Status",cls:"prt-c-tds",cell:r=>{const link=tds[r.v.documentNo];
      return <td key="tds" className="prt-c-tds">{link?<span className={`tdt-status ${tdsTone(link.status)}`}>{link.status??"Not Submitted"}</span>:<span className="tdt-zero" title="No TDS item with this Document No.">Not in TDS</span>}</td>;}},
    {group:"Material",label:"Lead Time (Days)",cell:r=>field(r,"leadTimeDays",r.v.leadTimeDays,"tdt-num")},
    {group:"RFQ & comparison",label:"RFQ Date",cls:"prt-c-date",cell:r=>field(r,"rfqDate",fmtDate(r.v.rfqDate),"prt-c-date")},
    {group:"RFQ & comparison",label:"Quotes",cell:r=>field(r,"quotesReceived",r.v.quotesReceived,"tdt-num")},
    {group:"RFQ & comparison",label:"Comparison Date",cls:"prt-c-date",cell:r=>field(r,"comparisonDate",fmtDate(r.v.comparisonDate),"prt-c-date")},
    {group:"RFQ & comparison",label:"Comparison Status",cls:"prt-c-cmp",cell:r=>field(r,"comparisonStatus",r.v.comparisonStatus&&<span className={`prt-cmp ${r.v.comparisonStatus==="Approved"?"ok":r.v.comparisonStatus==="Sent for Approval"?"sent":"prep"}`}>{r.v.comparisonStatus}</span>,"prt-c-cmp")},
    {group:"PO / LOI",label:"Target Date",cls:"prt-c-date",cell:r=>field(r,"poTargetDate",r.v.poTargetDate&&<span className={poOverdue(r.v,asOf)?"prt-late":""}>{fmtDate(r.v.poTargetDate)}</span>,"prt-c-date")},
    {group:"PO / LOI",label:"Type",cell:r=>field(r,"orderType",r.v.orderType)},
    {group:"PO / LOI",label:"PO / LOI No.",cls:"prt-c-no",cell:r=>field(r,"poNo",r.v.poNo,"prt-c-no tdt-mono")},
    {group:"PO / LOI",label:"PO / LOI Date",cls:"prt-c-date",cell:r=>field(r,"poDate",fmtDate(r.v.poDate),"prt-c-date")},
    {group:"PO / LOI",label:"Order Qty",cell:r=>field(r,"orderQty",fmtQty(r.v.orderQty),"tdt-num")},
    {group:"PO / LOI",label:"Value (₹, excl. GST)",cls:"prt-c-money",cell:r=>field(r,"orderValue",fmtMoney(r.v.orderValue),"prt-c-money tdt-num")},
    {group:"Site indent",label:"Indent No.",cls:"prt-c-no",cell:r=>field(r,"indentNo",r.v.indentNo,"prt-c-no tdt-mono")},
    {group:"Site indent",label:"Indent Date",cls:"prt-c-date",cell:r=>field(r,"indentDate",fmtDate(r.v.indentDate),"prt-c-date")},
    {group:"Site indent",label:"Indent Qty",cell:r=>field(r,"indentQty",fmtQty(r.v.indentQty),"tdt-num")},
    {group:"Manufacturing",label:"Clearance Date",cls:"prt-c-date",cell:r=>field(r,"mfgClearanceDate",fmtDate(r.v.mfgClearanceDate),"prt-c-date")},
    {group:"Manufacturing",label:"Expected Delivery",cls:"prt-c-date",cell:r=><td key="exp" className="prt-c-date prt-calc" title="Mfg. clearance date + lead time">{fmtDate(expectedDelivery(r.v))||none}</td>},
    {group:"Delivery",label:"Lots (site requirement → delivered)",cls:"prt-c-lots",cell:r=>{
      const body=<Lots lots={r.v.lots} asOf={asOf}/>;
      return <td key="lots" className={`prt-c-lots tdt-edit${dirtyCls(r,x=>x.lots)}`}>{canEdit?<button className="tdt-cellbtn" {...trigger("lots",r.item,`Edit delivery lots for ${r.v.documentNo}`)}>{r.v.lots.length?body:<span className="tdt-add">Add lot</span>}</button>:body}</td>;
    }},
    {group:"Delivery",label:"Delivered",cell:r=><td key="del" className="tdt-num prt-calc">{fmtQty(totalDelivered(r.v))}</td>},
    {group:"Delivery",label:"Balance",cell:r=>{const b=balanceQty(r.v);return <td key="bal" className="tdt-num prt-calc">{b===null?none:fmtQty(b)}</td>;}},
    {group:"Delivery",label:"Delivery %",cls:"prt-c-pct",cell:r=>{const p=deliveryPct(r.v);return <td key="pct" className="prt-c-pct prt-calc">{p===null?none:<span className="prt-pct"><i style={{width:`${p*100}%`}} className={p>=1?"full":""}/><b>{Math.round(p*100)}%</b></span>}</td>;}},
    {group:"Status",label:"Current Stage",cls:"prt-c-stage",cell:r=>{const s=stageOf(r.v);return <td key="stage" className="prt-c-stage"><span className={`prt-stage ${stageTone(s)}`}>{s}</span></td>;}},
    {group:"Status",label:"Remarks",cls:"tdt-c-comment",cell:r=>field(r,"remarks",r.v.remarks&&<Clamp title="Remarks"><span className="tdt-pre">{r.v.remarks}</span></Clamp>,"tdt-c-comment")},
  ];
  const groups=columns.reduce<{name:string;span:number}[]>((acc,c)=>{const last=acc.at(-1);if(last?.name===c.group)last.span++;else acc.push({name:c.group,span:1});return acc;},[]);

  return <MoreContext.Provider value={showMore}><div className="tdt-page">
    <div className="tdt-head">
      <div>
        {onBack&&<button className="tdt-back" onClick={onBack}><ArrowLeft size={14}/>All trackers</button>}
        <p className="tdt-muted">Procurement &amp; delivery · {items.length} items</p>
      </div>
      {canEdit&&data.project&&<button className="tdt-primary" onClick={()=>setEditing({item:null,input:emptyItem()})}><Plus size={15}/>Add item</button>}
    </div>

    {error&&<div className="tdt-alert" role="alert">{error}<button onClick={()=>setError("")} aria-label="Dismiss"><X size={14}/></button></div>}
    {message&&<div className="tdt-toast" role="status">{message}</div>}

    {!items.length?<section className="tdt-card tdt-empty">
      <h2>No procurement items yet</h2>
      <p>Use <b>Add item</b>, or import the Procurement &amp; Delivery Excel tracker from the Dash folder:</p>
      <code>npm run tracker:procurement:import -- "C:\path\to\Procurement_&_Delivery_Tracker.xlsx" --project "{data.project?.code}"</code>
    </section>:<>
      <section className="tdt-stats" aria-label="Summary">
        <Stat label="Total items" value={counts.total} tone="total" onClick={()=>setFilters(noFilters)}/>
        {STAGES.map(s=><Stat key={s} label={s} value={counts.byStage[s]} tone={`prt-${stageTone(s)}`} active={filters.stage===s} onClick={()=>toggle("stage",s)}/>)}
        <span className="tdt-stat-gap"/>
        {FIXES.map((f,i)=><Stat key={f} label={f} value={counts.byFix[f]} tone={`f${i+1}`} active={filters.fix===f} onClick={()=>toggle("fix",f)}/>)}
        <span className="tdt-stat-gap"/>
        <Stat label="PO / LOI overdue" value={counts.poOverdue} tone="bad" active={filters.poLate} onClick={()=>toggle("poLate",true)}/>
        <Stat label="Delivery overdue" value={counts.deliveryOverdue} tone="not" active={filters.deliveryLate} onClick={()=>toggle("deliveryLate",true)}/>
        <Stat label={`ordered · ${counts.ordered} of ${counts.total}`} value={fmtShort(counts.orderValue)} tone="sub"/>
      </section>

      {summary&&<PackageSummary rows={rows} asOf={asOf} counts={counts}/>}

      <section className="tdt-card">
        <div className="tdt-filters">
          <label className="tdt-search"><Search size={14}/><input value={filters.search} onChange={e=>setFilters(f=>({...f,search:e.target.value}))} placeholder="Search document no., description, make, vendor, PO, indent, DC"/></label>
          <Pick label="Service" value={filters.service} options={PROC_SERVICES} onChange={v=>setFilters(f=>({...f,service:v}))}/>
          <Pick label="Stage" value={filters.stage} options={STAGES} onChange={v=>setFilters(f=>({...f,stage:v}))}/>
          <Pick label="Priority" value={filters.fix} options={FIXES} onChange={v=>setFilters(f=>({...f,fix:v}))}/>
          {filtered&&<button className="tdt-link" onClick={()=>setFilters(noFilters)}><RotateCcw size={13}/>Clear</button>}
          <button className={`tdt-link prt-summary-toggle ${summary?"on":""}`} onClick={()=>setSummary(s=>!s)} aria-pressed={summary}><Table2 size={13}/>Package summary</button>
          <span className="tdt-muted tdt-count">{shown.length} of {items.length}</span>
        </div>
        <div className="tdt-sheet-wrap" ref={sheet}>
          <table className="tdt-sheet prt-sheet">
            <thead>
              <tr className="prt-groups">
                <th colSpan={3} className="tdt-sticky prt-g-lead"/>
                {groups.map((g,i)=><th key={i} colSpan={g.span} className={`prt-g prt-g${i}`}>{g.name==="Material"?"":g.name}</th>)}
              </tr>
              <tr className="prt-cols">
                <th className="tdt-c-sno tdt-sticky">S. No.</th><th className="tdt-c-svc tdt-sticky">Service</th><th className="tdt-c-desc tdt-sticky">Description</th>
                {columns.map(c=><th key={c.label} className={c.cls}>{c.label}</th>)}
              </tr>
            </thead>
            <tbody>
              {shown.map(r=>{
                const late=poOverdue(r.v,asOf)||deliveryOverdue(r.v,asOf);
                return <tr key={r.item.id} className={`${late?"tdt-late":""}${drafts[r.item.id]?" tdt-row-dirty":""}`}>
                  <td className="tdt-c-sno tdt-sticky"><div className="tdt-sno"><span>{r.v.sNo??""}</span>{canEdit&&<span className="tdt-row-actions">
                    <button onClick={()=>setEditing({item:r.item,input:r.v})} aria-label={`Edit ${r.v.documentNo}`} title="Edit"><Pencil size={12}/></button>
                    <button className="del" onClick={()=>setDeleting(r.item)} aria-label={`Delete ${r.v.documentNo}`} title="Delete"><Trash2 size={12}/></button></span>}</div></td>
                  <td className="tdt-c-svc tdt-sticky"><span className="tdt-svc">{r.v.service}</span></td>
                  <td className="tdt-c-desc tdt-sticky"><Clamp title={r.v.documentNo}>{r.v.description}</Clamp></td>
                  {columns.map(c=>c.cell(r))}
                </tr>;
              })}
            </tbody>
          </table>
          {!shown.length&&<div className="tdt-none">No items match these filters.</div>}
        </div>
      </section>
    </>}

    {dirty>0&&<div className="tdt-savebar" role="region" aria-label="Unsaved changes">
      <span><b>{dirty}</b> {dirty===1?"row has":"rows have"} unsaved changes</span>
      <button className="tdt-secondary" disabled={saving} onClick={()=>{setDrafts({});setPop(null);}}><X size={14}/>Don&apos;t save</button>
      <button className="tdt-primary" disabled={saving} onClick={()=>void saveAll()}><Save size={14}/>{saving?"Saving…":"Save"}</button>
    </div>}

    {pop&&popRow&&<CellPopover key={`${pop.kind}-${pop.itemId}`} pop={pop} value={popRow.v} tds={tds[popRow.v.documentNo]} mutate={mutate(popRow.item)} onClose={()=>setPop(null)}/>}

    {deleting&&<Confirm title={`Delete ${deleting.documentNo}?`} text={`“${deleting.description}” and all its delivery lots will be removed from the procurement tracker. This cannot be undone.`}
      onCancel={()=>setDeleting(null)} onConfirm={async()=>{
        await send("DELETE",{id:deleting.id,version:deleting.version});
        setData(d=>d&&({...d,items:d.items.filter(x=>x.id!==deleting.id)}));
        setDrafts(d=>{const c={...d};delete c[deleting.id];return c;});
        setDeleting(null);setMessage("Item deleted");
      }}/>}

    {more&&<Popover anchor={more.anchor} width={400} title={more.title} onClose={()=>setMore(null)}><div className="tdt-more-body">{more.body}</div></Popover>}

    {editing&&data.project&&<Editor projectId={data.project.id} editing={editing} canEdit={canEdit} tds={tds} asOf={asOf} onClose={()=>setEditing(null)}
      onSaved={(item,msg)=>{upsert([item]);setDrafts(d=>{const c={...d};delete c[item.id];return c;});setEditing(null);setMessage(msg);}}/>}
  </div></MoreContext.Provider>;
}

function Lots({lots,asOf}:{lots:ProcLot[];asOf:string}){
  if(!lots.length)return <span className="tdt-zero">—</span>;
  return <ul className="tdt-revlist prt-lots">{lots.map(l=><li key={l.lot} className={lotOverdue(l,asOf)?"late":""}><b>L{l.lot}</b><span>
    {(l.requiredQty!==null||l.requiredBy)&&<span className="prt-need">Need {fmtQty(l.requiredQty)||"—"}{l.requiredBy&&<> by {fmtDate(l.requiredBy)}</>}</span>}
    {(l.deliveredQty!==null||l.deliveryDate||l.dcNo)&&<span className="prt-got">Got {fmtQty(l.deliveredQty)||"—"}{l.deliveryDate&&<> on {fmtDate(l.deliveryDate)}</>}{l.dcNo&&<> · {l.dcNo}</>}</span>}
  </span></li>)}</ul>;
}

/** The Excel "Summary" sheet: package-wise milestones and fix-wise PO status. */
function PackageSummary({rows,asOf,counts}:{rows:Row[];asOf:string;counts:ReturnType<typeof countItems>}){
  const pct=(a:number,b:number)=>b?`${Math.round(a/b*100)}%`:"—";
  const totals=Object.fromEntries(MILESTONES.map(m=>[m.key,counts.byService.reduce((s,r)=>s+r.done[m.key],0)]));
  const fixRows=FIXES.map(f=>{const list=rows.map(r=>r.v).filter(v=>v.installationPriority===f);
    const targets=list.map(v=>v.poTargetDate).filter((d):d is string=>!!d).sort();
    return {f,total:list.length,target:targets[0]??null,po:list.filter(v=>v.poDate).length,full:list.filter(v=>stageOf(v)==="Fully Delivered").length,late:list.filter(v=>poOverdue(v,asOf)).length};});
  return <section className="tdt-card prt-summary">
    <div className="prt-summary-grid">
      <table>
        <thead><tr><th>Package</th><th>Items</th>{MILESTONES.map(m=><th key={m.key}>{m.label}</th>)}<th>% PO / LOI</th><th>% delivered</th></tr></thead>
        <tbody>
          {counts.byService.map(r=><tr key={r.name}><th>{r.name}</th><td>{r.total}</td>{MILESTONES.map(m=><td key={m.key} className={r.done[m.key]?"":"zero"}>{r.done[m.key]}</td>)}<td>{pct(r.done.po,r.total)}</td><td>{pct(r.done.full,r.total)}</td></tr>)}
          <tr className="total"><th>Total</th><td>{counts.total}</td>{MILESTONES.map(m=><td key={m.key}>{totals[m.key]}</td>)}<td>{pct(totals.po,counts.total)}</td><td>{pct(totals.full,counts.total)}</td></tr>
        </tbody>
      </table>
      <table>
        <thead><tr><th>Priority</th><th>Items</th><th>PO / LOI target</th><th>Issued</th><th>Fully delivered</th><th>Overdue</th></tr></thead>
        <tbody>{fixRows.map(r=><tr key={r.f}><th>{r.f}</th><td>{r.total}</td><td>{fmtDate(r.target)||"—"}</td><td>{r.po}</td><td>{r.full}</td><td className={r.late?"late":"zero"}>{r.late}</td></tr>)}</tbody>
      </table>
    </div>
  </section>;
}

function CellPopover({pop,value,tds,mutate,onClose}:{pop:Pop;value:ProcItemInput;tds?:TdsLink;mutate:Mutate;onClose:()=>void}){
  if(pop.kind==="lots")return <Popover anchor={pop.anchor} width={640} title={`Delivery lots · ${value.documentNo}`} onClose={onClose}>
    <LotsEditor value={value} onChange={change=>mutate(change)}/>
    <div className="tdt-pop-foot"><span className="tdt-spacer"/><button className="tdt-secondary small" onClick={onClose}>Done</button></div>
  </Popover>;
  if(pop.kind==="finalMake")return <FinalMakePopover anchor={pop.anchor} value={value} tds={tds} onClose={onClose} onApply={make=>{mutate(v=>({...v,finalMake:make}));onClose();}}/>;
  const f=fieldOf(pop.kind),key=pop.kind;
  if(f.kind==="select"){
    const current=value[key] as string|null;
    return <Popover anchor={pop.anchor} width={220} title={f.label} onClose={onClose}>
      <div className="tdt-menu">{[...f.options!,null].map(o=><button key={o??"none"} className={o===current?"on":""} onClick={()=>{mutate(v=>({...v,[key]:o}));onClose();}}>{o??"—"}{o===current&&<Check size={13}/>}</button>)}</div>
    </Popover>;
  }
  return <ValuePopover anchor={pop.anchor} field={f} value={value[key]} onClose={onClose} onApply={next=>{mutate(v=>({...v,[key]:next}));onClose();}}/>;
}

/** Single-field editor for text, number and date cells. Enter applies, Escape cancels. */
function ValuePopover({anchor,field,value,onApply,onClose}:{anchor:DOMRect;field:ReturnType<typeof fieldOf>;value:unknown;onApply:(v:unknown)=>void;onClose:()=>void}){
  const [text,setText]=useState(value===null||value===undefined?"":String(value));
  const numeric=field.kind==="int"||field.kind==="qty"||field.kind==="money";
  const parsed=numeric?(text.trim()===""?null:Number(text)):field.kind==="date"?(text||null):text.trim();
  const invalid=numeric&&parsed!==null&&(!Number.isFinite(parsed as number)||(parsed as number)<0||(field.kind==="int"&&!Number.isInteger(parsed)));
  const apply=()=>{if(!invalid)onApply(parsed);};
  const input=field.kind==="longtext"?<textarea className="tdt-pop-text" rows={4} value={text} onChange={e=>setText(e.target.value)} maxLength={field.max}/>
    :<input className="prt-pop-input" type={field.kind==="date"?"date":numeric?"number":"text"} min={numeric?0:undefined} step={field.kind==="int"?1:"any"} value={text} maxLength={field.max}
      onChange={e=>setText(e.target.value)} onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();apply();}}}/>;
  return <Popover anchor={anchor} width={field.kind==="longtext"?320:240} title={field.label} onClose={onClose}>
    {input}
    {invalid&&<p className="tdt-error prt-pop-error">Enter {field.kind==="int"?"a whole number":"a positive number"}.</p>}
    <div className="tdt-pop-foot">
      {(field.kind==="date"||numeric)&&text!==""&&<button className="tdt-link" onClick={()=>onApply(null)}>Clear</button>}
      <span className="tdt-spacer"/><button className="tdt-secondary small" onClick={onClose}>Cancel</button>
      <button className="tdt-primary small" disabled={invalid} onClick={apply}>Apply</button>
    </div>
  </Popover>;
}

/** Final make: pick one of the TDS-proposed makes or the tender makes, or type another. */
function FinalMakePopover({anchor,value,tds,onApply,onClose}:{anchor:DOMRect;value:ProcItemInput;tds?:TdsLink;onApply:(make:string)=>void;onClose:()=>void}){
  const groups=useMemo(()=>{
    const list=tenderMakeOptions(value.tenderMakes);
    return tds?.makes.length?[{label:"Proposed in TDS",makes:tds.makes},...list]:list;
  },[value.tenderMakes,tds]);
  const known=groups.some(g=>g.makes.includes(value.finalMake));
  const [picked,setPicked]=useState(known?value.finalMake:"");
  const [other,setOther]=useState(known?"":value.finalMake);
  const result=other.trim()||picked;
  return <Popover anchor={anchor} width={330} title="Final make" onClose={onClose}>
    <div className="tdt-makes-list">
      {!groups.length&&<p className="tdt-pop-hint">No makes listed in Tender Makes. Type the make below.</p>}
      {groups.map((g,i)=><div key={i} className="tdt-makes-group">{g.label&&<div className="tdt-makes-label">{g.label}</div>}
        {g.makes.map(m=><label key={m}><input type="radio" name="final-make" checked={!other.trim()&&picked===m} onChange={()=>{setPicked(m);setOther("");}}/>{m}</label>)}
      </div>)}
      <div className="tdt-makes-group"><div className="tdt-makes-label">Other</div>
        <input className="tdt-other prt-other" value={other} onChange={e=>setOther(e.target.value)} placeholder="Type make name" maxLength={200}/></div>
    </div>
    <div className="tdt-pop-foot">
      {value.finalMake&&<button className="tdt-link" onClick={()=>onApply("")}>Clear</button>}
      <span className="tdt-spacer"/><button className="tdt-secondary small" onClick={onClose}>Cancel</button>
      <button className="tdt-primary small" disabled={!result} onClick={()=>onApply(result)}>Apply</button>
    </div>
  </Popover>;
}

/** Table of delivery lots; edits apply immediately to the row (saved with the Save bar or the drawer). */
function LotsEditor({value,onChange,disabled=false}:{value:ProcItemInput;onChange:(change:(v:ProcItemInput)=>ProcItemInput)=>void;disabled?:boolean}){
  const numberOrNull=(s:string)=>s===""?null:Math.max(0,Number(s));
  const basis=orderBasis(value),next=Math.max(0,...value.lots.map(l=>l.lot))+1;
  return <div className="prt-lots-editor">
    {value.lots.length>0&&<table>
      <thead><tr><th/><th>Req. qty (site)</th><th>Req. by</th><th>Delivered qty</th><th>Delivery date</th><th>DC / invoice no.</th></tr></thead>
      <tbody>{value.lots.map(l=><tr key={l.lot}>
        <th>{lotLabel(l.lot)}</th>
        <td><input type="number" min={0} step="any" value={l.requiredQty??""} disabled={disabled} aria-label={`${lotLabel(l.lot)} required qty`} onChange={e=>onChange(v=>setLot(v,l.lot,{requiredQty:numberOrNull(e.target.value)}))}/></td>
        <td><input type="date" value={l.requiredBy??""} disabled={disabled} aria-label={`${lotLabel(l.lot)} required by`} onChange={e=>onChange(v=>setLot(v,l.lot,{requiredBy:e.target.value||null}))}/></td>
        <td><input type="number" min={0} step="any" value={l.deliveredQty??""} disabled={disabled} aria-label={`${lotLabel(l.lot)} delivered qty`} onChange={e=>onChange(v=>setLot(v,l.lot,{deliveredQty:numberOrNull(e.target.value)}))}/></td>
        <td><input type="date" value={l.deliveryDate??""} disabled={disabled} aria-label={`${lotLabel(l.lot)} delivery date`} onChange={e=>onChange(v=>setLot(v,l.lot,{deliveryDate:e.target.value||null}))}/></td>
        <td><input type="text" value={l.dcNo} maxLength={100} disabled={disabled} aria-label={`${lotLabel(l.lot)} DC or invoice number`} onChange={e=>onChange(v=>setLot(v,l.lot,{dcNo:e.target.value}))}/></td>
      </tr>)}</tbody>
    </table>}
    <div className="prt-lots-foot">
      <span className="tdt-muted">{basis!==null?<>Delivered {fmtQty(totalDelivered(value))} of {fmtQty(basis)} {value.unit} · balance {fmtQty(balanceQty(value))}</>:"Enter Order Qty (or a numeric BOQ Qty) to track the balance."}</span>
      <span className="tdt-spacer"/>
      {!disabled&&value.lots.length>0&&<button type="button" className="tdt-link prt-remove" onClick={()=>onChange(removeLastLot)}><Trash2 size={13}/>Remove {lotLabel(value.lots.at(-1)!.lot)}</button>}
      {!disabled&&next<=MAX_LOTS&&<button type="button" className="tdt-link" onClick={()=>onChange(addLot)}><Plus size={13}/>Add {lotLabel(next)}</button>}
    </div>
  </div>;
}

function Editor({projectId,editing,canEdit,tds,asOf,onClose,onSaved}:{projectId:string;editing:{item:ProcItem|null;input:ProcItemInput};canEdit:boolean;tds:Record<string,TdsLink>;asOf:string;onClose:()=>void;onSaved:(item:ProcItem,msg:string)=>void}){
  const [form,setForm]=useState<ProcItemInput>(structuredClone(editing.input));
  const [busy,setBusy]=useState(false),[error,setError]=useState("");
  const isNew=!editing.item,readOnly=!canEdit;
  useEffect(()=>{const esc=(e:KeyboardEvent)=>{if(e.key==="Escape")onClose();};document.addEventListener("keydown",esc);return()=>document.removeEventListener("keydown",esc);},[onClose]);
  const set=(key:ProcFieldKey,value:unknown)=>setForm(f=>({...f,[key]:value}));
  const link=tds[form.documentNo];
  const makeOptions=[...(link?.makes??[]),...tenderMakeOptions(form.tenderMakes).flatMap(g=>g.makes)];
  const stage=stageOf(form);

  async function save(){
    setBusy(true);setError("");
    try{
      const result=isNew?await send("POST",{projectId,item:form}):await send("PATCH",{id:editing.item!.id,version:editing.item!.version,item:form});
      onSaved(result.item,isNew?"Item added":"Changes saved");
    }catch(e:any){setError(e.message);}finally{setBusy(false);}
  }

  return <div className="tdt-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)onClose();}}>
    <aside className="tdt-drawer" role="dialog" aria-modal="true" aria-label={isNew?"Add procurement item":"Edit procurement item"}>
      <div className="tdt-drawer-head">
        <div><p className="tdt-muted">{isNew?"New procurement item":editing.item!.documentNo}</p><h2>{isNew?"Add procurement item":editing.item!.description}</h2></div>
        <button onClick={onClose} aria-label="Close"><X size={18}/></button>
      </div>
      <div className="tdt-drawer-body">
        <div className="prt-calc-strip">
          <span className={`prt-stage ${stageTone(stage)}`}>{stage}</span>
          <span><Truck size={13}/>Expected delivery <b>{fmtDate(expectedDelivery(form))||"—"}</b></span>
          <span>TDS <b>{link?link.status??"Not Submitted":"Not in TDS"}</b></span>
          {poOverdue(form,asOf)&&<span className="prt-late">PO / LOI overdue</span>}
        </div>
        <fieldset disabled={readOnly||busy}>
          {PROC_SECTIONS.map(section=><div key={section} className="prt-section">
            <h3>{section}</h3>
            <div className="tdt-form">
              {PROC_FIELDS.filter(f=>f.section===section).map(f=>{
                const v=form[f.key] as any;
                const wide=f.kind==="longtext"||f.key==="description";
                return <label key={f.key} className={wide?"wide":""}><span>{f.label}{f.required&&" *"}</span>
                  {f.kind==="select"?<select value={v??""} onChange={e=>set(f.key,e.target.value||null)}>{!f.required&&<option value="">—</option>}{f.options!.map(o=><option key={o}>{o}</option>)}</select>
                  :f.kind==="longtext"?<textarea rows={3} value={v??""} maxLength={f.max} onChange={e=>set(f.key,e.target.value)}/>
                  :f.kind==="date"?<input type="date" value={v??""} onChange={e=>set(f.key,e.target.value||null)}/>
                  :f.kind==="text"?<input type="text" value={v??""} maxLength={f.max} list={f.key==="finalMake"?"prt-make-options":undefined} onChange={e=>set(f.key,e.target.value)}/>
                  :<input type="number" min={0} step={f.kind==="int"?1:"any"} value={v??""} onChange={e=>set(f.key,e.target.value===""?null:Number(e.target.value))}/>}
                </label>;
              })}
            </div>
          </div>)}
          <datalist id="prt-make-options">{[...new Set(makeOptions)].map(m=><option key={m} value={m}/>)}</datalist>
          <div className="prt-section"><h3>Delivery lots</h3><LotsEditor value={form} onChange={change=>setForm(change)} disabled={readOnly||busy}/></div>
        </fieldset>
      </div>
      <div className="tdt-drawer-foot">
        {error&&<p className="tdt-error" role="alert">{error}</p>}
        {readOnly?<span className="tdt-muted">View only.</span>:<>
          <span className="tdt-spacer"/>
          <button className="tdt-secondary" onClick={onClose} disabled={busy}>Cancel</button>
          <button className="tdt-primary" onClick={()=>void save()} disabled={busy}>{busy?"Saving…":isNew?"Add item":"Save changes"}</button>
        </>}
      </div>
    </aside>
  </div>;
}

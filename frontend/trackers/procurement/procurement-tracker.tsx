"use client";
import TrackerExcel from "../shared/tracker-excel";
import { PROC_FIELDS as EXPORT_FIELDS } from "./schema";
import type {overviewTrackerScope} from "@/lib/tracker";
import {useCallback,useEffect,useMemo,useRef,useState,type ReactNode} from "react";
import {Plus,X,Trash2,Pencil,Check,Truck,ChevronDown,ChevronRight,Link2} from "lucide-react";
import {tenderMakeOptions} from "../tds/schema";
import {fixChoices} from "../tds/schema";
import {PROC_FIELDS,PROC_SECTIONS,PROC_SERVICES,FIXES,STAGES,MAX_LOTS,MILESTONES,fieldOf,lotLabel,newLot,emptyItem,countItems,
  orderBasis,totalDelivered,balanceQty,deliveryPct,expectedDelivery,stageOf,poOverdue,lotOverdue,deliveryOverdue,
  type ProcItem,type ProcItemInput,type ProcPayload,type ProcFieldKey,type ProcLot,type Stage,type TdsLink} from "./schema";
import {today,fmtDate,same,request,MoreContext,Clamp,Stat,Pick,Popover,Confirm,DateCellButton,Blank,ValuePopover,SheetToolbar,SheetActions,SheetHeading,SheetColumnLinks,useSheetPage,useUndo,useFullScreen,dateMax,draftStep,savedStep} from "../shared/sheet-ui";
import {StatusRing,ServiceBars,type ChartStatus} from "../shared/summary";
import {colors,tdsColors} from "@/lib/chart-palette";
import "../shared/sheet.css";
import "./procurement-tracker.css";

const send=(projectId:string,method:string,body:unknown)=>request(`${API}?project=${encodeURIComponent(projectId)}`,method,body);
const API="/dash-api/trackers/procurement";
const toInput=(i:ProcItem):ProcItemInput=>{const {id:_i,projectId:_p,position:_o,version:_v,...rest}=i;return structuredClone(rest);};
const qtyFmt=new Intl.NumberFormat("en-IN",{maximumFractionDigits:3});
const moneyFmt=new Intl.NumberFormat("en-IN",{maximumFractionDigits:0});
const fmtQty=(n:number|null)=>n===null?"":qtyFmt.format(n);
const fmtMoney=(n:number|null)=>n===null?"":`₹${moneyFmt.format(n)}`;
/** ₹ in lakh / crore for the summary chip. */
const fmtShort=(n:number)=>n>=1e7?`₹${(n/1e7).toFixed(2)} Cr`:n>=1e5?`₹${(n/1e5).toFixed(2)} L`:`₹${moneyFmt.format(n)}`;
/** Ordered: PO / LOI issued or any later stage. */
const isOrdered=(v:ProcItemInput)=>STAGES.indexOf(stageOf(v))>=STAGES.indexOf("PO / LOI Issued");
// Procurement ring: the four buying steps. "PO / LOI issued" counts every item that has been ordered (incl. later stages).
const ORDERED="Ordered";
const RING:ChartStatus[]=[
  {key:"Not Started",label:"Not started",color:tdsColors["Not recorded"]},
  {key:"RFQ Floated",label:"RFQ floated",color:colors.amber},
  {key:"Comparison Done",label:"Comparison done",color:colors.purple},
  {key:ORDERED,label:"PO / LOI issued",color:colors.blue},
];
const ringKey=(v:ProcItemInput)=>isOrdered(v)?ORDERED:stageOf(v);
// Progress bars under the ring: how many of all items have reached each step (an item counts in every step it has passed).
const PROGRESS:{key:string;label:string;color:string;done:(v:ProcItemInput)=>boolean}[]=[
  {key:"m:indent",label:"Indent received",color:"#a8c7f5",done:v=>!!v.indentDate},
  {key:"m:mfg",label:"Under manufacturing",color:"#95a8eb",done:v=>!!v.mfgClearanceDate},
  {key:"m:started",label:"Part delivered",color:"#7fc4b5",done:v=>totalDelivered(v)>0},
  {key:"m:full",label:"Fully delivered",color:colors.teal,done:v=>stageOf(v)==="Fully Delivered"},
];
const stageMatch=(v:ProcItemInput,stage:string)=>stage===ORDERED?isOrdered(v)
  :stage.startsWith("m:")?!!PROGRESS.find(p=>p.key===stage)?.done(v):stageOf(v)===stage;
/** Column groups that fold into one summary column; click the group header to open them. */
const FOLDING=["RFQ","Comparison","PO / LOI","Site indent","Manufacturing","Delivery"];
const FOLD_HINT:Record<string,string>={"RFQ":"Date · status · target","Comparison":"Date · status · target","PO / LOI":"Type · no. · date · value","Site indent":"No. · date · qty","Manufacturing":"Clearance · expected","Delivery":"Lots · delivered"};
/** Service and first fix sent by a click on the project Overview (?trade=FPS&workStage=First fix). */
function filtersFromLink():Filters{
  if(typeof window==="undefined")return noFilters;
  const q=new URLSearchParams(window.location.search),trade=q.get("trade")??"";
  return {...noFilters,service:(PROC_SERVICES as readonly string[]).includes(trade)?trade:"",fix:q.get("workStage")==="First fix"?"First Fix":""};
}
const stageTone=(s:Stage)=>`s${STAGES.indexOf(s)}`;
const tdsTone=(s:string|null)=>!s?"none":s==="Approved"?"ok":s==="Approved with Comments"?"okc":s==="Under Review"?"review":"bad";

type Filters={search:string;service:string;stage:string;fix:string;poLate:boolean;deliveryLate:boolean};
const noFilters:Filters={search:"",service:"",stage:"",fix:"",poLate:false,deliveryLate:false};
type PopKind=ProcFieldKey|"lots"|"finalMake";
type Pop={kind:PopKind;itemId:string;anchor:DOMRect};
type Mutate=(change:(v:ProcItemInput)=>ProcItemInput)=>void;
type Row={item:ProcItem;v:ProcItemInput;n:number};

const setLot=(v:ProcItemInput,n:number,patch:Partial<ProcLot>):ProcItemInput=>({...v,lots:v.lots.map(l=>l.lot===n?{...l,...patch}:l)});
const addLot=(v:ProcItemInput):ProcItemInput=>{const next=Math.max(0,...v.lots.map(l=>l.lot))+1;return next>MAX_LOTS?v:{...v,lots:[...v.lots,newLot(next)]};};
const removeLastLot=(v:ProcItemInput):ProcItemInput=>({...v,lots:v.lots.slice(0,-1)});

/** Procurement & Delivery tracker for one dashboard project (Trackers → Procurement). */
export default function ProcurementTracker({projectId,onBack,overviewScope}:{projectId:string;onBack?:()=>void;overviewScope?:ReturnType<typeof overviewTrackerScope>}){
  const canEdit=true;
  const [data,setData]=useState<ProcPayload|null>(null);
  const [error,setError]=useState("");
  const [filters,setFilters]=useState<Filters>(()=>overviewScope ? noFilters : filtersFromLink());
  const [overviewFilterCleared,setOverviewFilterCleared]=useState(false);
  const activeOverviewScope=overviewFilterCleared ? undefined : overviewScope;
  const [drafts,setDrafts]=useState<Record<string,ProcItemInput>>({});
  const [saving,setSaving]=useState(false);
  const [pop,setPop]=useState<Pop|null>(null);
  const [editing,setEditing]=useState<{item:ProcItem|null;input:ProcItemInput}|null>(null);
  const [deleting,setDeleting]=useState<ProcItem|null>(null);
  const [message,setMessage]=useState("");
  const [more,setMore]=useState<{anchor:DOMRect;title:string;body:ReactNode}|null>(null);
  const [open,setOpen]=useState<string[]>(()=>[...FOLDING]);
  const flip=(group:string)=>setOpen(o=>o.includes(group)?o.filter(g=>g!==group):[...o,group]);
  const sheet=useRef<HTMLDivElement>(null);
  // Group links under "All items": open the group if it is folded, then slide the sheet so it starts right after the frozen columns.
  const [jump,setJump]=useState<{group:string;n:number}|null>(null);
  const jumpTo=(group:string)=>{if(FOLDING.includes(group))setOpen(o=>o.includes(group)?o:[...o,group]);setJump(j=>({group,n:(j?.n??0)+1}));};
  useEffect(()=>{
    if(!jump)return;
    const frame=requestAnimationFrame(()=>{
      const wrap=sheet.current,th=wrap?.querySelector<HTMLElement>(`th[data-group="${jump.group}"]`),lead=wrap?.querySelector<HTMLElement>("th.prt-g-lead");
      if(!wrap||!th)return;
      const left=wrap.scrollLeft+th.getBoundingClientRect().left-wrap.getBoundingClientRect().left-(lead?.offsetWidth??0);
      wrap.scrollTo({left:Math.max(0,left),behavior:"smooth"});
    });
    return()=>cancelAnimationFrame(frame);
  },[jump]);
  const undo=useUndo();
  const fullScreen=useFullScreen();
  const itemsRef=useRef<ProcItem[]>([]);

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
  // TDS status is owned by the TDS tracker: pick up its latest values when this tab regains focus, and every 30 s.
  useEffect(()=>{
    const refresh=async()=>{
      if(document.hidden)return;
      try{const res=await fetch(`${API}?project=${encodeURIComponent(projectId)}`,{cache:"no-store",credentials:"same-origin"});if(!res.ok)return;
        const body=await res.json();setData(d=>d&&({...d,tds:body.tds}));}catch{}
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
  itemsRef.current=items;
  const tds=data?.tds??{};
  // S. No. is the row's place in the sheet, so it always runs 1, 2, 3 … and closes up after a delete.
  const rows=useMemo<Row[]>(()=>items.map((item,i)=>({item,v:drafts[item.id]??toInput(item),n:i+1})),[items,drafts]);
  const asOf=today();
  const counts=useMemo(()=>countItems(rows.map(r=>r.v),asOf),[rows,asOf]);
  // skip: filters left out so the charts show every stage (and, for the service bars, every service) in scope.
  const matches=(v:ProcItemInput,skip:{service?:boolean;stage?:boolean}={})=>{
    const q=filters.search.trim().toLowerCase();
    return (skip.service||!filters.service||v.service===filters.service)
      &&(skip.stage||!filters.stage||stageMatch(v,filters.stage))
      &&(!filters.fix||v.installationPriority===filters.fix)
      &&(!filters.poLate||poOverdue(v,asOf))
      &&(!filters.deliveryLate||deliveryOverdue(v,asOf))
      &&(!q||[v.documentNo,v.description,v.tenderMakes,v.finalMake,v.vendor,v.poNo,v.indentNo,v.remarks,...v.lots.map(l=>l.dcNo)].join(" ").toLowerCase().includes(q));
  };
  const scopedRows=activeOverviewScope ? rows.filter(row=>activeOverviewScope.ids.has(row.item.id)) : rows;
  const shown=scopedRows.filter(({v})=>matches(v));
  const sheetPage=useSheetPage(shown,JSON.stringify([filters,overviewFilterCleared]));
  const scope=scopedRows.map(r=>r.v).filter(v=>matches(v,{stage:true}));
  const acrossServices=scopedRows.map(r=>r.v).filter(v=>matches(v,{service:true,stage:true}));
  const filtered=!!activeOverviewScope||!same(filters,noFilters);
  const toggle=<K extends keyof Filters>(key:K,value:Filters[K])=>setFilters(f=>({...f,[key]:f[key]===value?noFilters[key]:value}));

  function mutate(item:ProcItem):Mutate{
    return change=>{undo.push(draftStep(setDrafts,item.id,drafts[item.id]));setDrafts(d=>{
      const original=toInput(item),next=change(structuredClone(d[item.id]??original)),copy={...d};
      if(same(next,original))delete copy[item.id];else copy[item.id]=next;
      return copy;
    });};
  }
  function upsert(list:ProcItem[]){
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
      const before=changes.map(c=>({id:c.id,item:toInput(items.find(i=>i.id===c.id)!)}));
      const result=await send(projectId,"PUT",{changes});
      upsert(result.items);setDrafts({});setMessage(`${result.items.length} ${result.items.length===1?"row":"rows"} saved`);
      undo.push(savedStep(saveCtx,"last save",before));
    }catch(e:any){setError(e.message);}finally{setSaving(false);}
  }
  const actions=data&&<SheetActions addLabel="Add item"
      onAdd={canEdit&&data?.project?()=>setEditing({item:null,input:emptyItem()}):undefined}
      dirty={dirty} saving={saving} onSave={()=>void saveAll()} onDiscard={()=>{setDrafts({});setPop(null);undo.clear();}}
      undo={canEdit?undo:undefined} onUndo={()=>void runUndo()} {...fullScreen}/>;
  const showMore=useCallback((anchor:DOMRect,title:string,body:ReactNode)=>setMore({anchor,title,body}),[]);

  if(error&&!data)return <div className="tdt-page"><div className="tdt-alert">{error}<button onClick={()=>void load()}>Retry</button></div></div>;
  if(!data)return <div className="tdt-page"><p className="tdt-muted">Loading procurement…</p></div>;

  const popRow=pop&&rows.find(r=>r.item.id===pop.itemId);
  const dirtyCls=(r:Row,pick:(x:ProcItemInput)=>unknown)=>drafts[r.item.id]&&!same(pick(r.v),pick(toInput(r.item)))?" tdt-dirty":"";
  const trigger=(kind:PopKind,item:ProcItem,label:string)=>({"data-pop-trigger":"",onClick:(e:React.MouseEvent<HTMLElement>)=>{const el=e.currentTarget;setPop(p=>p&&p.kind===kind&&p.itemId===item.id?null:{kind,itemId:item.id,anchor:el.getBoundingClientRect()});},"aria-label":label,"aria-expanded":pop?.kind===kind&&pop.itemId===item.id});
  const none=<span className="tdt-zero">—</span>;

  // Clicking anywhere in the cell edits it: dates open the calendar directly, other fields open a small editor.
  const field=(r:Row,key:ProcFieldKey,display:ReactNode,cls="")=>{
    const f=fieldOf(key),value=r.v[key],empty=value===null||value===""||display===""||display===null||display===undefined;
    const tdCls=`${cls} tdt-edit${dirtyCls(r,x=>x[key])}`;
    if(!canEdit)return <td key={key} className={tdCls}>{empty?none:display}</td>;
    const body=empty?<Blank/>:<span>{display}</span>;
    if(f.kind==="date")return <td key={key} className={`${tdCls} tdt-fill`}><DateCellButton value={value as string|null} max={dateMax(f.label)} label={`Set ${f.label} for ${r.v.documentNo}`} onPick={d=>mutate(r.item)(v=>({...v,[key]:d}))}>{body}</DateCellButton></td>;
    return <td key={key} className={`${tdCls} tdt-fill`}><button className="tdt-cellbtn" {...trigger(key,r.item,`Edit ${f.label} for ${r.v.documentNo}`)}>
      {body}{f.kind==="select"?<ChevronDown size={13} className="tdt-cell-hint"/>:<Pencil size={12} className="tdt-cell-hint"/>}</button></td>;
  };
  const lines=(t:string)=>t&&<span className="tdt-pre tdt-lines">{t}</span>;
  // Material details (shared with TDS) are changed only from the Edit drawer (pencil next to the S. No.), not in the cell.
  const fixed=(key:string,display:ReactNode,cls="")=><td key={key} className={cls}>{display===""||display===null||display===undefined||display===false?none:display}</td>;
  const prio=(r:Row)=>r.v.priority??tds[r.v.documentNo]?.priority??null;

  // Column groups mirror the Excel tracker. Each column renders its own <td>.
  const columns:{group:string;label:string;cls?:string;cell:(r:Row)=>ReactNode}[]=[
    {group:"Material",label:"Document No.",cls:"tdt-c-doc",cell:r=><td key="doc" className="tdt-c-doc tdt-mono">{r.v.documentNo}</td>},
    {group:"Material",label:"Installation Priority",cls:"prt-c-fix",cell:r=>fixed("fix",r.v.installationPriority&&<span className={`prt-fix f${[...FIXES,"Third Fix"].indexOf(r.v.installationPriority)+1}`}>{r.v.installationPriority}</span>,"prt-c-fix")},
    {group:"Material",label:"Priority",cls:"prt-c-prio",cell:r=>{const p=prio(r);return fixed("prio",p&&<span className={`tdt-prio p${p}`}>{p}</span>,"prt-c-prio");}},
    {group:"Material",label:"Lead Time (Days)",cls:"prt-c-lead",cell:r=>fixed("lead",r.v.leadTimeDays,"prt-c-lead tdt-num")},
    {group:"Material",label:"BOQ Qty",cls:"prt-c-qty",cell:r=>fixed("qty",r.v.boqQty,"prt-c-qty tdt-num")},
    {group:"Material",label:"Unit",cls:"prt-c-unit",cell:r=>fixed("unit",r.v.unit,"prt-c-unit")},
    {group:"Material",label:"Tender Makes",cls:"tdt-c-makes",cell:r=>fixed("makes",r.v.tenderMakes&&<Clamp title="Tender makes" lines={2}><span className="tdt-pre">{r.v.tenderMakes}</span></Clamp>,"tdt-c-makes")},
    {group:"Material",label:"Final Make",cls:"prt-c-make",cell:r=>{
      const link=tds[r.v.documentNo],tdsMakes=link?.makes.filter(m=>m.toLowerCase()!==r.v.finalMake.toLowerCase())??[],
        display=r.v.finalMake?<>{<span className="prt-make">{r.v.finalMake}</span>}{tdsMakes.length>0&&<span className="tdt-linkmake" title="Proposed makes in the TDS tracker">TDS: <b>{tdsMakes.join(" / ")}</b></span>}</>:link?.makes.length?<span className="tdt-add" title="Proposed in TDS">TDS: {link.makes.join(" / ")}</span>:canEdit?<span className="tdt-add">Select make</span>:none;
      return <td key="fm" className={`prt-c-make tdt-edit${dirtyCls(r,x=>x.finalMake)}${canEdit?" tdt-fill":""}`}>{canEdit?<button className="tdt-cellbtn" {...trigger("finalMake",r.item,`Choose final make for ${r.v.documentNo}`)}><span>{display}</span><ChevronDown size={13} className="tdt-cell-hint"/></button>:display}</td>;
    }},
    {group:"Material",label:"Vendor / Supplier",cls:"prt-c-vendor",cell:r=>field(r,"vendor",r.v.vendor,"prt-c-vendor")},
    // Read live from the TDS tracker (latest revision's status, matched by Document No.). Not editable here: change it in the TDS tracker.
    {group:"Material",label:"TDS Status (from TDS)",cls:"prt-c-tds",cell:r=>{const link=tds[r.v.documentNo];
      return <td key="tds" className="prt-c-tds prt-calc" title={link?"Latest status from the TDS tracker. Update it in the TDS tracker.":"No TDS item with this Document No."}>
        {link?<span className="tdt-linked"><span className={`tdt-status ${tdsTone(link.status)}`}>{link.status??"Pending"}</span><Link2 size={12} aria-label="Linked to TDS tracker"/></span>:<span className="tdt-zero">Not in TDS</span>}</td>;}},
    {group:"RFQ",label:"RFQ Date",cls:"prt-c-date",cell:r=>field(r,"rfqDate",fmtDate(r.v.rfqDate),"prt-c-date")},
    {group:"RFQ",label:"Quotes Received (Nos)",cell:r=>field(r,"quotesReceived",r.v.quotesReceived,"tdt-num")},
    {group:"RFQ",label:"Status",cls:"prt-c-rfq",cell:r=>field(r,"rfqStatus",r.v.rfqStatus&&<span className={`prt-cmp ${r.v.rfqStatus==="Done"?"ok":"pend"}`}>{r.v.rfqStatus}</span>,"prt-c-rfq")},
    {group:"RFQ",label:"Target Date",cls:"prt-c-date",cell:r=>field(r,"rfqTargetDate",r.v.rfqTargetDate&&<span className={!r.v.rfqDate&&r.v.rfqTargetDate<asOf?"prt-late":""}>{fmtDate(r.v.rfqTargetDate)}</span>,"prt-c-date")},
    {group:"Comparison",label:"Comparison Date",cls:"prt-c-date",cell:r=>field(r,"comparisonDate",fmtDate(r.v.comparisonDate),"prt-c-date")},
    {group:"Comparison",label:"Status",cls:"prt-c-cmp",cell:r=>field(r,"comparisonStatus",r.v.comparisonStatus&&<span className={`prt-cmp ${r.v.comparisonStatus==="Approved"?"ok":r.v.comparisonStatus==="Sent for Approval"?"sent":"prep"}`}>{r.v.comparisonStatus}</span>,"prt-c-cmp")},
    {group:"Comparison",label:"Target Date",cls:"prt-c-date",cell:r=>field(r,"comparisonTargetDate",r.v.comparisonTargetDate&&<span className={!r.v.comparisonDate&&r.v.comparisonTargetDate<asOf?"prt-late":""}>{fmtDate(r.v.comparisonTargetDate)}</span>,"prt-c-date")},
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
    ...Array.from({length:3},(_,index)=>{
      const number=index+1;
      const group=lotLabel(number);
      const lotFor=(row:Row)=>row.v.lots.find(lot=>lot.lot===number);
      const lotColumn=(label:string, cls:string, display:(lot:ProcLot)=>ReactNode)=>({
        group,label,cls,cell:(row:Row)=>{
          const lot=lotFor(row);
          return <td key={group+label} className={cls||undefined}>{lot?display(lot)||none:none}</td>;
        },
      });
      return [
        lotColumn("Req. Qty (Site)","tdt-num",lot=>fmtQty(lot.requiredQty)),
        lotColumn("Req. By Date","prt-c-date",lot=>fmtDate(lot.requiredBy)),
        lotColumn("Delivered Qty","tdt-num",lot=>fmtQty(lot.deliveredQty)),
        lotColumn("Delivery Date","prt-c-date",lot=>fmtDate(lot.deliveryDate)),
        lotColumn("DC / Invoice No.","prt-c-no tdt-mono",lot=>lot.dcNo),
      ];
    }).flat(),
    {group:"Delivery",label:"Lots (site requirement → delivered)",cls:"prt-c-lots",cell:r=>{
      const body=<Lots lots={r.v.lots} asOf={asOf}/>;
      return <td key="lots" className={`prt-c-lots tdt-edit${dirtyCls(r,x=>x.lots)}${canEdit?" tdt-fill":""}`}>{canEdit?<button className="tdt-cellbtn" {...trigger("lots",r.item,`Edit delivery lots for ${r.v.documentNo}`)}><span>{r.v.lots.length?body:<span className="tdt-add">Add lot</span>}</span><Pencil size={12} className="tdt-cell-hint"/></button>:body}</td>;
    }},
    {group:"Delivery",label:"Total Delivered Qty",cell:r=><td key="del" className="tdt-num prt-calc">{fmtQty(totalDelivered(r.v))}</td>},
    {group:"Delivery",label:"Balance Qty",cell:r=>{const b=balanceQty(r.v);return <td key="bal" className="tdt-num prt-calc">{b===null?none:fmtQty(b)}</td>;}},
    {group:"Delivery",label:"Delivery %",cls:"prt-c-pct",cell:r=>{const p=deliveryPct(r.v);return <td key="pct" className="prt-c-pct prt-calc">{p===null?none:<span className="prt-pct"><i style={{width:`${p*100}%`}} className={p>=1?"full":""}/><b>{Math.round(p*100)}%</b></span>}</td>;}},
    {group:"Status",label:"Current Stage",cls:"prt-c-stage",cell:r=>{const s=stageOf(r.v);return <td key="stage" className="prt-c-stage"><span className={`prt-stage ${stageTone(s)}`}>{s}</span></td>;}},
    {group:"Status",label:"Remarks",cls:"tdt-c-comment",cell:r=>field(r,"remarks",lines(r.v.remarks),"tdt-c-comment")},
  ];
  // A folded group shows one light summary column; clicking it (or its header) opens the full columns.
  const small=(parts:ReactNode[])=>{const list=parts.filter(Boolean);return list.length?<span className="prt-sum-lines">{list.map((p,i)=><span key={i}>{p}</span>)}</span>:none;};
  const summaryOf=(group:string,r:Row):ReactNode=>{const v=r.v;switch(group){
    case "RFQ":return small([v.rfqDate&&`RFQ ${fmtDate(v.rfqDate)}`,v.rfqStatus,v.rfqTargetDate&&<span className={!v.rfqDate&&v.rfqTargetDate<asOf?"prt-late":""}>Target {fmtDate(v.rfqTargetDate)}</span>]);
    case "Comparison":return small([v.comparisonDate&&`Comp. ${fmtDate(v.comparisonDate)}`,v.comparisonStatus,v.comparisonTargetDate&&<span className={!v.comparisonDate&&v.comparisonTargetDate<asOf?"prt-late":""}>Target {fmtDate(v.comparisonTargetDate)}</span>]);
    case "PO / LOI":return small([(v.orderType||v.poNo)&&[v.orderType,v.poNo].filter(Boolean).join(" "),v.poDate&&fmtDate(v.poDate),
      !v.poDate&&v.poTargetDate&&<span className={poOverdue(v,asOf)?"prt-late":""}>Target {fmtDate(v.poTargetDate)}</span>,
      (v.orderQty!==null||v.orderValue!==null)&&[v.orderQty!==null&&`Qty ${fmtQty(v.orderQty)}`,v.orderValue!==null&&fmtMoney(v.orderValue)].filter(Boolean).join(" · ")]);
    case "Site indent":return small([v.indentNo,v.indentDate&&fmtDate(v.indentDate),v.indentQty!==null&&`Qty ${fmtQty(v.indentQty)}`]);
    case "Manufacturing":return small([v.mfgClearanceDate&&`Clearance ${fmtDate(v.mfgClearanceDate)}`,expectedDelivery(v)&&`Expected ${fmtDate(expectedDelivery(v))}`]);
    case "Delivery":{const p=deliveryPct(v),b=orderBasis(v);return small([v.lots.length>0&&`${v.lots.length} ${v.lots.length===1?"lot":"lots"}`,
      (b!==null||v.lots.length>0)&&`Delivered ${fmtQty(totalDelivered(v))}${b!==null?` of ${fmtQty(b)}`:""}`,p!==null&&`${Math.round(p*100)}%`]);}
    default:return none;}};
  const shownColumns=columns.flatMap<typeof columns[number]>((c,i)=>{
    if(!FOLDING.includes(c.group)||open.includes(c.group))return [c];
    if(columns[i-1]?.group===c.group)return [];
    return [{group:c.group,label:FOLD_HINT[c.group],cls:"prt-c-sum",cell:(r:Row)=><td key={`sum-${c.group}`} className="prt-c-sum">
      <button className="prt-sum" onClick={()=>flip(c.group)} aria-label={`Open ${c.group} columns for ${r.v.documentNo}`}>{summaryOf(c.group,r)}</button></td>}];
  });
  const groups=shownColumns.reduce<{name:string;span:number}[]>((acc,c)=>{const last=acc.at(-1);if(last?.name===c.group)last.span++;else acc.push({name:c.group,span:1});return acc;},[]);

  return <MoreContext.Provider value={showMore}><div className="tdt-page">
    <SheetToolbar onBack={onBack}/>

    {error&&<div className="tdt-alert" role="alert">{error}<button onClick={()=>setError("")} aria-label="Dismiss"><X size={14}/></button></div>}
    {message&&<div className="tdt-toast" role="status">{message}</div>}

    <div className="register-dashboard">
      <div className="register-scope">
        <div className="register-scope-options">
          <label><span>Service</span><select aria-label="Service filter" value={filters.service} onChange={e=>setFilters(f=>({...f,service:e.target.value}))}><option value="">All services</option>{PROC_SERVICES.map(s=><option key={s}>{s}</option>)}</select></label>
          <label className="work-stage-select"><span>Installation priority</span><select aria-label="Installation priority filter" value={filters.fix} onChange={e=>setFilters(f=>({...f,fix:e.target.value}))}><option value="">All fixes</option>{FIXES.map(s=><option key={s}>{s}</option>)}</select></label>
          <label><span>Stage</span><select aria-label="Stage filter" value={filters.stage} onChange={e=>setFilters(f=>({...f,stage:e.target.value}))}>
            <option value="">All stages</option>{STAGES.map(stage=><option key={stage}>{stage}</option>)}
            <option value={ORDERED}>All ordered</option>
            <optgroup label="Delivery milestones">{PROGRESS.map(step=><option key={step.key} value={step.key}>{step.label}</option>)}</optgroup>
          </select></label>
          {counts.poOverdue>0&&<button className={`tdt-chip warn ${filters.poLate?"on":""}`} onClick={()=>toggle("poLate",true)}>{counts.poOverdue} PO / LOI overdue</button>}
          {counts.deliveryOverdue>0&&<button className={`tdt-chip warn ${filters.deliveryLate?"on":""}`} onClick={()=>toggle("deliveryLate",true)}>{counts.deliveryOverdue} delivery overdue</button>}
          {activeOverviewScope&&<span>Overview filter: {activeOverviewScope.label}</span>}
          {filtered&&<button className="clear-filters" onClick={()=>{setFilters(noFilters);setOverviewFilterCleared(true);}}>Clear all filters</button>}
        </div>
      </div>

      <div className="register-charts">
        <StatusRing title="Procurement status" subtitle={`${scope.length} items · ${filters.service||"all services"} · ${fmtShort(scope.reduce((n,v)=>n+(v.orderValue??0),0))} order value`}
          statuses={RING} items={scope} statusOf={ringKey} done={isOrdered} doneLabel="ordered" active={filters.stage} allKey={ORDERED} allLabel="All stages"
          onPick={k=>toggle("stage",k)} onAll={()=>setFilters(f=>({...f,stage:""}))} foot="PO / LOI issued or later" hint="Select a stage to filter rows">
          <div className="prt-delivery">
            <div className="prt-delivery-head"><span>Indent &amp; delivery</span><span>done / {scope.length} items · pending</span></div>
            <div className="stage-chart">{PROGRESS.map(p=>{const n=scope.filter(p.done).length,on=filters.stage===p.key;
              return <button key={p.key} className={`stage-chart-row prt-progress ${on?"chart-filter-active":""}`} aria-pressed={on} aria-label={`Filter ${p.label}: ${n} of ${scope.length}`} onClick={()=>toggle("stage",p.key)}>
                <span>{p.label}</span><div className="stage-track"><i style={{width:`${scope.length?n/scope.length*100:0}%`,background:p.color}}/></div>
                <b>{n}<em>/{scope.length}</em></b><small>{scope.length-n} left</small></button>;})}</div>
          </div>
        </StatusRing>
        {/* Bars fill from the left: ordered first, not started last. */}
        <ServiceBars title="Orders by service" subtitle="Across all services · select a segment" services={PROC_SERVICES} statuses={[...RING].reverse()} items={acrossServices} legend
          serviceOf={v=>v.service} statusOf={ringKey} done={isOrdered} doneLabel="Ordered" service={filters.service}
          onService={s=>toggle("service",s)} onSegment={(service,stage)=>setFilters(f=>({...f,service,stage}))} onAll={()=>setFilters(f=>({...f,service:"",stage:""}))}
          foot="Ordered = PO / LOI issued or later"/>
      </div>

      <section className={`surface complete-tracker tdt-register${fullScreen.full?" tdt-full":""}`}>
        <SheetHeading title="All items" rowLabel="items" shown={shown.length} total={items.length}
          filtered={filtered} search={filters.search} onSearch={search=>setFilters(f=>({...f,search}))}
          placeholder="Search documents, vendors, PO or delivery" actions={actions}/>
        <SheetColumnLinks groups={groups} onJump={jumpTo}/>
        {sheetPage.navigation}
        <div className="tdt-sheet-wrap" ref={sheet}>
          <table className="tdt-sheet prt-sheet">
            <thead>
              <tr className="prt-groups">
                <th colSpan={3} className="tdt-sticky prt-g-lead"/>
                {groups.map((g,i)=><th key={i} colSpan={g.span} data-group={g.name} className={`prt-g prt-g${i}`}>{g.name==="Material"?"":FOLDING.includes(g.name)
                  ?<button className="prt-g-toggle" aria-expanded={open.includes(g.name)} onClick={()=>flip(g.name)}>{open.includes(g.name)?<ChevronDown size={12}/>:<ChevronRight size={12}/>}{g.name}</button>:g.name}</th>)}
              </tr>
              <tr className="prt-cols">
                <th className="tdt-c-sno tdt-sticky">S. No.</th><th className="tdt-c-svc tdt-sticky">Service</th><th className="tdt-c-desc tdt-sticky">Description</th>
                {shownColumns.map(c=><th key={`${c.group}-${c.label}`} className={c.cls}>{c.cls==="prt-c-sum"?<button className="prt-sum-h" onClick={()=>flip(c.group)}>{c.label}</button>:c.label}</th>)}
              </tr>
            </thead>
            <tbody>
              {sheetPage.visible.map(r=>{
                const late=poOverdue(r.v,asOf)||deliveryOverdue(r.v,asOf);
                return <tr key={r.item.id} className={`${late?"tdt-late":""}${drafts[r.item.id]?" tdt-row-dirty":""}`}>
                  <td className="tdt-c-sno tdt-sticky"><div className="tdt-sno"><span>{r.n}</span>{canEdit&&<span className="tdt-row-actions">
                    <button onClick={()=>setEditing({item:r.item,input:r.v})} aria-label={`Edit ${r.v.documentNo}`} title="Edit"><Pencil size={12}/></button></span>}</div></td>
                  <td className="tdt-c-svc tdt-sticky"><span className="tdt-svc">{r.v.service}</span></td>
                  <td className="tdt-c-desc tdt-sticky"><Clamp title={r.v.documentNo} lines={2}>{r.v.description}</Clamp></td>
                  {shownColumns.map(c=>c.cell(r))}
                </tr>;
              })}
            </tbody>
          </table>
          {!shown.length&&<div className="tdt-none">{items.length ? "No items match these filters." : "No procurement items yet"}</div>}
        </div>
        <TrackerExcel name={data.project?.code + " - Procurement tracker"}
          columns={EXPORT_FIELDS} rows={items}/>
      </section>
    </div>

    {pop&&popRow&&<CellPopover key={`${pop.kind}-${pop.itemId}`} pop={pop} value={popRow.v} tds={tds[popRow.v.documentNo]} mutate={mutate(popRow.item)} onClose={()=>setPop(null)}/>}

    {deleting&&<Confirm title={`Delete ${deleting.documentNo}?`} text={`“${deleting.description}” and all its delivery lots will be removed from the procurement tracker. This cannot be undone.`}
      onCancel={()=>setDeleting(null)} onConfirm={async()=>{
        await send(projectId,"DELETE",{id:deleting.id,version:deleting.version});
        removeRow(deleting.id);undo.clear();
        setDrafts(d=>{const c={...d};delete c[deleting.id];return c;});
        setDeleting(null);setMessage("Item deleted");
      }}/>}

    {more&&<Popover anchor={more.anchor} width={400} title={more.title} onClose={()=>setMore(null)}><div className="tdt-more-body">{more.body}</div></Popover>}

    {editing&&data.project&&<Editor projectId={data.project.id} editing={editing} canEdit={canEdit} tds={tds} asOf={asOf} onClose={()=>setEditing(null)}
      onDelete={editing.item?()=>{const item=editing.item!;setEditing(null);setDeleting(item);}:undefined}
      onSaved={(item,msg)=>{
        if(editing.item)undo.push(savedStep(saveCtx,`edit of ${item.documentNo}`,[{id:item.id,item:toInput(editing.item)}]));
        upsert([item]);setDrafts(d=>{const c={...d};delete c[item.id];return c;});setEditing(null);setMessage(msg);}}/>}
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
    return <Popover anchor={pop.anchor} width={190} label={f.label} compact onClose={onClose}>
      <div className="tdt-menu">{(f.required?[...f.options!]:[...f.options!,null]).map(o=><button key={o??"none"} className={o===current?"on":""} onClick={()=>{mutate(v=>({...v,[key]:o}));onClose();}}>{o??"—"}{o===current&&<Check size={13}/>}</button>)}</div>
    </Popover>;
  }
  return <ValuePopover anchor={pop.anchor} title={f.label} kind={f.kind as "text"|"longtext"|"int"|"qty"|"money"} max={f.max} value={value[key]} onClose={onClose} onApply={next=>{mutate(v=>({...v,[key]:next}));onClose();}}/>;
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
        <td><input type="date" value={l.deliveryDate??""} max={today()} disabled={disabled} aria-label={`${lotLabel(l.lot)} delivery date`} onChange={e=>onChange(v=>setLot(v,l.lot,{deliveryDate:e.target.value||null}))}/></td>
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

function Editor({projectId,editing,canEdit,tds,asOf,onClose,onSaved,onDelete}:{projectId:string;editing:{item:ProcItem|null;input:ProcItemInput};canEdit:boolean;tds:Record<string,TdsLink>;asOf:string;onClose:()=>void;onSaved:(item:ProcItem,msg:string)=>void;onDelete?:()=>void}){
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
      const result=isNew?await send(projectId,"POST",{projectId,item:form}):await send(projectId,"PATCH",{id:editing.item!.id,version:editing.item!.version,item:form});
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
          <span>TDS <b>{link?link.status??"Pending":"Not in TDS"}</b></span>
          {poOverdue(form,asOf)&&<span className="prt-late">PO / LOI overdue</span>}
        </div>
        <fieldset disabled={readOnly||busy}>
          {PROC_SECTIONS.map(section=><div key={section} className="prt-section">
            <h3>{section}</h3>
            <div className="tdt-form">
              {PROC_FIELDS.filter(f=>f.section===section&&f.key!=="sNo"&&!f.hidden).map(f=>{
                const v=form[f.key] as any;
                const wide=f.kind==="longtext"||f.key==="description";
                return <label key={f.key} className={wide?"wide":""}><span>{f.label}{f.required&&" *"}</span>
                  {f.kind==="select"?<select value={v??""} onChange={e=>set(f.key,e.target.value||null)}>{!f.required&&<option value="">—</option>}{(f.key==="installationPriority"?fixChoices(v):f.options!).map(o=><option key={o}>{o}</option>)}</select>
                  :f.kind==="longtext"?<textarea rows={3} value={v??""} maxLength={f.max} onChange={e=>set(f.key,e.target.value)}/>
                  :f.kind==="date"?<input type="date" value={v??""} max={dateMax(f.label)} onChange={e=>set(f.key,e.target.value||null)}/>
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
          {onDelete&&<button className="tdt-link prt-remove prt-delete" onClick={onDelete} disabled={busy}><Trash2 size={13}/>Delete item</button>}
          <span className="tdt-spacer"/>
          <button className="tdt-secondary" onClick={onClose} disabled={busy}>Cancel</button>
          <button className="tdt-primary" onClick={()=>void save()} disabled={busy}>{busy?"Saving…":isNew?"Add item":"Save changes"}</button>
        </>}
      </div>
    </aside>
  </div>;
}

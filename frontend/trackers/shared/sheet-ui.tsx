"use client";
// Building blocks shared by the tracker sheets (TDS, Procurement …). Styles: ./sheet.css (tdt- prefix).
import {createContext,useEffect,useLayoutEffect,useRef,useState,type ReactNode} from "react";
import {workspaceEvent} from "@/lib/local-workspace";
import {createPortal} from "react-dom";
import {ChevronDown,CalendarDays,Check,ArrowLeft,Save,X,Undo2,Maximize2,Minimize2,Search} from "lucide-react";

export const today=()=>new Date().toLocaleDateString("en-CA",{timeZone:"Asia/Kolkata"});
export const fmtDate=(d:string|null)=>d?new Date(d+"T12:00:00").toLocaleDateString("en-GB",{day:"2-digit",month:"short",year:"2-digit"}):"";
/**
 * Dates of something that has happened (submitted, received, comparison done …) cannot be in the future;
 * planned dates (target, tentative, required-by, expected) can. Returns the latest date allowed, or undefined.
 */
export const futureAllowed=(label:string)=>/target|tentative|required|expected|planned/i.test(label);
export const dateMax=(label:string)=>futureAllowed(label)?undefined:today();
export const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);

/** Sends a change to a tracker API (admin only). Throws with the server's message. */
export async function request(api:string,method:string,body:unknown){
  const res=await fetch(api,{method,headers:{"Content-Type":"application/json","X-Dash-Request":"1"},body:JSON.stringify(body),credentials:"same-origin",cache:"no-store"});
  const data=await res.json().catch(()=>({error:"Unexpected server response."}));
  if(!res.ok)throw new Error(data.error||"The change could not be saved.");
  if(data.saved)window.dispatchEvent(new CustomEvent(workspaceEvent,{detail:data.saved}));
  return data;
}


/** Kept for older callers; "View more" now opens in place (see Clamp). */
export const MoreContext=createContext<(anchor:DOMRect,title:string,body:ReactNode)=>void>(()=>{});
/**
 * Shows at most `lines` lines; "View more" slides the row open in place to show everything,
 * "View less" slides it back.
 */
/** Shows the first `lines` lines; "View more" opens the rest in place (the row grows). fade=false: no fade-out, for one-line lists. */
export function Clamp({children,title,lines=3,fade=true}:{children:ReactNode;title:string;lines?:number;fade?:boolean}){
  const ref=useRef<HTMLDivElement>(null),[overflow,setOverflow]=useState(false),[open,setOpen]=useState(false),[full,setFull]=useState(0);
  useLayoutEffect(()=>{
    const content=ref.current;
    if(!content)return;
    const measure=()=>{
      const height=content.scrollHeight;
      const lineHeight=parseFloat(getComputedStyle(content).lineHeight);
      setFull(height);
      setOverflow(height>lines*lineHeight+2);
    };
    measure();
    const observer=new ResizeObserver(measure);
    observer.observe(content);
    return ()=>observer.disconnect();
  },[lines]);
  const expanded=open&&overflow;
  return <div className="tdt-clamp-wrap">
    <div className={`tdt-clamp ${overflow&&!expanded&&fade?"cut":""}`} style={{maxHeight:expanded?`${full}px`:`${lines*1.5}em`}}><div ref={ref}>{children}</div></div>
    {overflow&&<button type="button" className="tdt-more" aria-expanded={expanded} aria-label={`${open?"Show less of":"Show all of"} ${title}`} onClick={e=>{e.stopPropagation();setOpen(o=>!o);}}>{open?"View less":"View more"}</button>}
  </div>;
}

/**
 * One-step undo for edits made in the table (a make picked, a status or date changed …).
 * Only the latest edit can be undone, and only once. Adding or deleting a row is never undone:
 * a row goes away only through Delete.
 */
export type UndoEntry={label:string;run:()=>Promise<void>|void;key?:string};
export function useUndo(){
  const [entry,setEntry]=useState<UndoEntry|null>(null),[busy,setBusy]=useState(false);
  const typing=useRef<{key:string;at:number}|null>(null);
  return {
    last:entry?.label??null,busy,
    /** Replaces the undo step. Repeated edits of the same row in quick succession (typing) count as one step. */
    push(next:UndoEntry){
      const now=Date.now(),prev=typing.current;
      typing.current=next.key?{key:next.key,at:now}:null;
      if(next.key&&prev?.key===next.key&&now-prev.at<1500)return;
      setEntry(next);
    },
    clear(){typing.current=null;setEntry(null);},
    /** Runs the undo step. Throws if it could not be undone (the step is kept so it can be retried). */
    async undo(){
      if(!entry)return null;
      setBusy(true);
      try{await entry.run();typing.current=null;setEntry(null);return entry.label;}finally{setBusy(false);}
    },
  };
}
export type Undo=ReturnType<typeof useUndo>;

/** Records an unsaved table edit of one row, so Undo puts that row's draft back to how it was. */
export function draftStep<V>(setDrafts:(fn:(d:Record<string,V>)=>Record<string,V>)=>void,id:string,before:V|undefined):UndoEntry{
  return {key:`draft:${id}`,label:"last edit",run:()=>setDrafts(d=>{const c={...d};if(before===undefined)delete c[id];else c[id]=before;return c;})};
}

/** Undo step for saved table edits: puts the rows back to how they were before the save. */
export function savedStep<I extends {id:string;version:number}>({send,current,upsert}:{
  send:(method:string,body:unknown)=>Promise<any>;current:()=>I[];upsert:(list:I[])=>void;
},label:string,before:{id:string;item:unknown}[]):UndoEntry{
  const versionOf=(id:string)=>{const row=current().find(i=>i.id===id);if(!row)throw new Error("That row has been deleted, so this change cannot be undone.");return row.version;};
  return {label,run:async()=>{
    const result=await send("PUT",{changes:before.map(b=>({id:b.id,version:versionOf(b.id),item:b.item}))});upsert(result.items);}};
}

/** Full-screen table: on/off, Escape leaves it. Spread `full`/`onFull` into SheetActions and add `tdt-full` to the sheet section. */
export function useFullScreen(){
  const [full,setFull]=useState(false);
  useEffect(()=>{
    if(!full)return;
    const esc=(e:KeyboardEvent)=>{if(e.key==="Escape"&&!document.querySelector(".tdt-backdrop,.tdt-pop"))setFull(false);};
    document.addEventListener("keydown",esc);return()=>document.removeEventListener("keydown",esc);
  },[full]);
  return {full,onFull:()=>setFull(f=>!f)};
}

const SHEET_PAGE_SIZE = 100;

export function useSheetPage<T>(rows: readonly T[], filters: string) {
  const [selection, setSelection] = useState({ filters, page: 0 });
  const lastPage = Math.max(0, Math.ceil(rows.length / SHEET_PAGE_SIZE) - 1);
  const page = selection.filters === filters ? Math.min(selection.page, lastPage) : 0;
  const start = page * SHEET_PAGE_SIZE;
  const end = Math.min(start + SHEET_PAGE_SIZE, rows.length);
  const visible = rows.slice(start, end);
  const navigation = lastPage > 0 ? <nav className="prt-jump" aria-label="Table pages">
    <button type="button" disabled={page === 0} onClick={() => setSelection({filters, page:page - 1})}>Previous</button>
    <span aria-live="polite">{start + 1}–{end} of {rows.length}</span>
    <button type="button" disabled={page === lastPage} onClick={() => setSelection({filters, page:page + 1})}>Next</button>
  </nav> : null;
  return { visible, navigation };
}

export function SheetHeading({ title, rowLabel, shown, total, filtered, search, onSearch, placeholder, actions }: {
  title: string;
  rowLabel: string;
  shown: number;
  total: number;
  filtered: boolean;
  search: string;
  onSearch: (value: string) => void;
  placeholder: string;
  actions: ReactNode;
}) {
  return <div className="tracker-title">
    <div><h2>{title}</h2><p aria-live="polite">{shown} of {total} {rowLabel}{filtered ? " · filtered" : ""}</p></div>
    <label className="table-search"><Search size={13}/>
      <input aria-label={placeholder} value={search} placeholder={placeholder} onChange={event => onSearch(event.target.value)}/>
      {search && <button type="button" aria-label="Clear search" onClick={() => onSearch("")}><X size={12}/></button>}
    </label>
    <div className="tracker-actions">{actions}</div>
  </div>;
}

export function SheetColumnLinks({ groups, onJump }: {
  groups: readonly { name: string }[];
  onJump: (group: string) => void;
}) {
  return <nav className="prt-jump" aria-label="Go to column group">
    {groups.map(({ name }) => <button type="button" key={name} onClick={() => onJump(name)}>{name}</button>)}
  </nav>;
}

export function scrollToSheetGroup(sheet: HTMLElement | null, group: string) {
  if (!sheet) return;
  const heading = Array.from(sheet.querySelectorAll<HTMLElement>("th[data-group]")).find(cell => cell.dataset.group === group);
  if (!heading) return;
  const frozen = sheet.querySelector<HTMLElement>("th.prt-g-lead");
  const left = sheet.scrollLeft + heading.getBoundingClientRect().left - sheet.getBoundingClientRect().left - (frozen?.offsetWidth ?? 0);
  sheet.scrollTo({ left: Math.max(0, left), behavior: "smooth" });
}

export function SheetToolbar({onBack}:{onBack?:()=>void}){
  const [slot,setSlot]=useState<HTMLElement|null>(null);
  useEffect(()=>{setSlot(document.getElementById("sheet-toolbar"));},[]);
  if(!onBack)return null;
  const body=<button className="tdt-back" onClick={onBack}><ArrowLeft size={13}/>Back to register</button>;
  return slot?createPortal(body,slot):<div className="tdt-head">{body}</div>;
}

/** Sheet actions at the right of the (sticky) filter bar: Add, Undo, Save, Discard. */
export function SheetActions({addLabel,onAdd,dirty,saving,onSave,onDiscard,undo,onUndo,full,onFull}:{
  addLabel:string;onAdd?:()=>void;dirty:number;saving:boolean;onSave:()=>void;onDiscard:()=>void;
  undo?:{last:string|null;busy:boolean};onUndo?:()=>void;
  /** Full-screen table toggle. */
  full?:boolean;onFull?:()=>void;
}){
  return <div className="tbar-actions">
    {onFull&&<button className="tbar-btn icon" onClick={onFull} aria-pressed={!!full} title={full?"Exit full screen (Esc)":"Open the table full screen"} aria-label={full?"Exit full screen":"Full screen table"}>{full?<Minimize2 size={14}/>:<Maximize2 size={14}/>}</button>}
    {onAdd&&<button className="tbar-btn add" onClick={onAdd} title={addLabel}>Add</button>}
    {/* Undo, Save and Discard appear only once there is something to undo, save or discard. */}
    {onUndo&&undo&&(undo.last||undo.busy)&&<button className="tbar-btn" disabled={undo.busy||saving} onClick={onUndo}
      title={undo.last?`Undo ${undo.last}`:"Nothing to undo"}><Undo2 size={14}/>{undo.busy?"Undoing…":"Undo"}</button>}
    {onAdd&&dirty>0&&<button className="tbar-btn primary" disabled={saving} onClick={onSave}
      title={dirty?`${dirty} unsaved ${dirty===1?"row":"rows"}`:"No unsaved changes"}><Save size={14}/>{saving?"Saving…":dirty?`Save (${dirty})`:"Save"}</button>}
    {onAdd&&dirty>0&&<button className="tbar-btn" disabled={saving} onClick={onDiscard}><X size={14}/>Discard</button>}
  </div>;
}

/** Calendar button: opens the browser date picker directly. */
export function DatePick({label,onPick,max}:{label:string;onPick:(date:string)=>void;max?:string}){
  const input=useRef<HTMLInputElement>(null);
  return <span className="tdt-datepick">
    <button className="tdt-cellicon" aria-label={label} title={label} onClick={()=>{const el=input.current;if(!el)return;el.value="";try{el.showPicker();}catch{el.focus();}}}><CalendarDays size={14}/></button>
    <input ref={input} type="date" max={max} tabIndex={-1} aria-hidden="true" onChange={e=>{if(e.target.value&&!(max&&e.target.value>max))onPick(e.target.value);}}/>
  </span>;
}

/**
 * Whole-cell date editor: clicking anywhere in the cell opens the browser calendar directly.
 * Picking a date applies it; the calendar's "Clear" empties it.
 */
export function DateCellButton({value,label,onPick,children,max}:{value:string|null;label:string;onPick:(date:string|null)=>void;children:ReactNode;max?:string}){
  const input=useRef<HTMLInputElement>(null);
  const open=()=>{const el=input.current;if(!el)return;el.value=value??"";try{el.showPicker();}catch{el.focus();}};
  return <span className="tdt-datecell">
    <button type="button" className="tdt-cellbtn" aria-label={label} title={label} onClick={open}>{children}<CalendarDays size={13} className="tdt-cell-hint"/></button>
    <input ref={input} type="date" max={max} tabIndex={-1} aria-hidden="true" onChange={e=>{const d=e.target.value||null;if(!(d&&max&&d>max))onPick(d);}}/>
  </span>;
}
/** Empty editable cell: a small box to click and fill. */
export const Blank=()=><span className="tdt-blank" aria-hidden="true"/>;

/** Menu of options for a select cell. */
export function MenuPopover({anchor,title,options,current,onPick,onClose,label=o=>o??"—"}:{anchor:DOMRect;title:string;options:readonly (string|null)[];current:string|null;onPick:(o:string|null)=>void;onClose:()=>void;label?:(o:string|null)=>string}){
  return <Popover anchor={anchor} width={190} label={title} compact onClose={onClose}>
    <div className="tdt-menu">{options.map(o=><button key={o??"none"} className={o===current?"on":""} onClick={()=>{onPick(o);onClose();}}>{label(o)}{o===current&&<Check size={13}/>}</button>)}</div>
  </Popover>;
}

/** Single-value editor for text and number cells. Enter applies, Escape cancels. */
export function ValuePopover({anchor,title,kind,max,value,onApply,onClose}:{anchor:DOMRect;title:string;kind:"text"|"longtext"|"int"|"qty"|"money";max?:number;value:unknown;onApply:(v:unknown)=>void;onClose:()=>void}){
  const [text,setText]=useState(value===null||value===undefined?"":String(value));
  const numeric=kind!=="text"&&kind!=="longtext";
  const parsed=numeric?(text.trim()===""?null:Number(text)):text.trim();
  const invalid=numeric&&parsed!==null&&(!Number.isFinite(parsed as number)||(parsed as number)<0||(kind==="int"&&!Number.isInteger(parsed)));
  const apply=()=>{if(!invalid)onApply(parsed);};
  return <Popover anchor={anchor} width={kind==="longtext"?320:250} title={title} onClose={onClose}>
    {kind==="longtext"?<textarea className="tdt-pop-text" rows={4} value={text} onChange={e=>setText(e.target.value)} maxLength={max}/>
      :<input className="prt-pop-input" type={numeric?"number":"text"} min={numeric?0:undefined} step={kind==="int"?1:"any"} value={text} maxLength={max}
        onChange={e=>setText(e.target.value)} onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();apply();}}}/>}
    {invalid&&<p className="tdt-error prt-pop-error">Enter {kind==="int"?"a whole number":"a positive number"}.</p>}
    <div className="tdt-pop-foot">
      {numeric&&text!==""&&<button className="tdt-link" onClick={()=>onApply(null)}>Clear</button>}
      <span className="tdt-spacer"/><button className="tdt-secondary small" onClick={onClose}>Cancel</button>
      <button className="tdt-primary small" disabled={invalid} onClick={apply}>Apply</button>
    </div>
  </Popover>;
}

export function Stat({label,value,tone="",active=false,onClick}:{label:string;value:ReactNode;tone?:string;active?:boolean;onClick?:()=>void}){
  const body=<><b>{value}</b><span>{label}</span></>;
  return onClick?<button className={`tdt-stat ${tone} ${active?"on":""}`} onClick={onClick} aria-pressed={active}>{body}</button>:<div className={`tdt-stat ${tone}`}>{body}</div>;
}
export function Drop({canEdit,props,children}:{canEdit:boolean;props:Record<string,unknown>;children:ReactNode}){
  return canEdit?<button className="tdt-drop" {...props}><span>{children}</span><ChevronDown size={13} className="tdt-drop-icon"/></button>:<>{children}</>;
}
export function Pick({label,value,options,onChange}:{label:string;value:string;options:readonly string[];onChange:(v:string)=>void}){
  return <label className="tdt-pick"><span>{label}</span><select value={value} onChange={e=>onChange(e.target.value)}><option value="">All</option>{options.map(o=><option key={o}>{o}</option>)}</select></label>;
}

/** Floating panel anchored to a cell. Closes on outside click or Escape. */
export function Popover({anchor,width=280,title,label,compact,onClose,children}:{anchor:DOMRect;width?:number;title?:string;label?:string;compact?:boolean;onClose:()=>void;children:ReactNode}){
  const ref=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    ref.current?.querySelector<HTMLElement>("input,textarea,select,button")?.focus();
  },[]);
  useEffect(()=>{
    const down=(e:PointerEvent)=>{const t=e.target as HTMLElement;if(!ref.current?.contains(t)&&!t.closest?.("[data-pop-trigger]"))onClose();};
    const key=(e:KeyboardEvent)=>{if(e.key==="Escape"){e.stopPropagation();onClose();}};
    document.addEventListener("pointerdown",down,true);document.addEventListener("keydown",key,true);
    return()=>{document.removeEventListener("pointerdown",down,true);document.removeEventListener("keydown",key,true);};
  },[onClose]);
  const left=Math.max(8,Math.min(anchor.left,window.innerWidth-width-12));
  const above=anchor.bottom>window.innerHeight*0.6;
  const style=above?{left,width,bottom:window.innerHeight-anchor.top+4,maxHeight:anchor.top-16}:{left,width,top:anchor.bottom+4,maxHeight:window.innerHeight-anchor.bottom-16};
  return <div ref={ref} className={`tdt-pop${compact?" compact":""}`} style={style} role="dialog" aria-label={title??label}>{title&&<div className="tdt-pop-title">{title}</div>}{children}</div>;
}

export function Confirm({title,text,onConfirm,onCancel}:{title:string;text:string;onConfirm:()=>Promise<void>;onCancel:()=>void}){
  const [busy,setBusy]=useState(false),[error,setError]=useState("");
  useEffect(()=>{const esc=(e:KeyboardEvent)=>{if(e.key==="Escape")onCancel();};document.addEventListener("keydown",esc);return()=>document.removeEventListener("keydown",esc);},[onCancel]);
  return <div className="tdt-backdrop center" onMouseDown={e=>{if(e.target===e.currentTarget)onCancel();}}>
    <div className="tdt-confirm-box" role="alertdialog" aria-modal="true" aria-label={title}>
      <h2>{title}</h2><p>{text}</p>{error&&<p className="tdt-error">{error}</p>}
      <div className="tdt-pop-foot"><span className="tdt-spacer"/><button className="tdt-secondary" onClick={onCancel} disabled={busy} autoFocus>Cancel</button>
        <button className="tdt-danger" disabled={busy} onClick={async()=>{setBusy(true);setError("");try{await onConfirm();}catch(e:any){setError(e.message);setBusy(false);}}}>{busy?"Deleting…":"Delete"}</button></div>
    </div>
  </div>;
}

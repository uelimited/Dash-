"use client";
// Building blocks shared by the tracker sheets (TDS, Procurement …). Styles: ./sheet.css (tdt- prefix).
import {createContext,useContext,useEffect,useLayoutEffect,useRef,useState,type ReactNode} from "react";
import {ChevronDown,CalendarDays} from "lucide-react";

export const today=()=>new Date().toLocaleDateString("en-CA",{timeZone:"Asia/Kolkata"});
export const fmtDate=(d:string|null)=>d?new Date(d+"T12:00:00").toLocaleDateString("en-GB",{day:"2-digit",month:"short",year:"2-digit"}):"";
export const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);

/** Sends a change to a tracker API (admin only). Throws with the server's message. */
export async function request(api:string,method:string,body:unknown){
  const res=await fetch(api,{method,headers:{"Content-Type":"application/json","X-Dash-Request":"1"},body:JSON.stringify(body),credentials:"same-origin",cache:"no-store"});
  const data=await res.json().catch(()=>({error:"Unexpected server response."}));
  if(!res.ok)throw new Error(data.error||"The change could not be saved.");
  return data;
}

/** Shows at most `lines` lines; adds "View more" when the content is cut off. */
export const MoreContext=createContext<(anchor:DOMRect,title:string,body:ReactNode)=>void>(()=>{});
export function Clamp({children,title,lines=3}:{children:ReactNode;title:string;lines?:number}){
  const ref=useRef<HTMLDivElement>(null),[cut,setCut]=useState(false),showMore=useContext(MoreContext);
  useLayoutEffect(()=>{const el=ref.current;if(el)setCut(el.scrollHeight>el.clientHeight+2);});
  return <div className="tdt-clamp-wrap">
    <div ref={ref} className={`tdt-clamp ${cut?"cut":""}`} style={{maxHeight:`${lines*1.5}em`}}>{children}</div>
    {cut&&<button className="tdt-more" data-pop-trigger onClick={e=>showMore(e.currentTarget.getBoundingClientRect(),title,children)}>View more</button>}
  </div>;
}

/** Calendar button: opens the browser date picker directly. */
export function DatePick({label,onPick}:{label:string;onPick:(date:string)=>void}){
  const input=useRef<HTMLInputElement>(null);
  return <span className="tdt-datepick">
    <button className="tdt-cellicon" aria-label={label} title={label} onClick={()=>{const el=input.current;if(!el)return;el.value="";try{el.showPicker();}catch{el.focus();}}}><CalendarDays size={14}/></button>
    <input ref={input} type="date" tabIndex={-1} aria-hidden="true" onChange={e=>{if(e.target.value)onPick(e.target.value);}}/>
  </span>;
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
export function Popover({anchor,width=280,title,onClose,children}:{anchor:DOMRect;width?:number;title?:string;onClose:()=>void;children:ReactNode}){
  const ref=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    const down=(e:PointerEvent)=>{const t=e.target as HTMLElement;if(!ref.current?.contains(t)&&!t.closest?.("[data-pop-trigger]"))onClose();};
    const key=(e:KeyboardEvent)=>{if(e.key==="Escape"){e.stopPropagation();onClose();}};
    document.addEventListener("pointerdown",down,true);document.addEventListener("keydown",key,true);
    ref.current?.querySelector<HTMLElement>("input,textarea,select,button")?.focus();
    return()=>{document.removeEventListener("pointerdown",down,true);document.removeEventListener("keydown",key,true);};
  },[onClose]);
  const left=Math.max(8,Math.min(anchor.left,window.innerWidth-width-12));
  const above=anchor.bottom>window.innerHeight*0.6;
  const style=above?{left,width,bottom:window.innerHeight-anchor.top+4,maxHeight:anchor.top-16}:{left,width,top:anchor.bottom+4,maxHeight:window.innerHeight-anchor.bottom-16};
  return <div ref={ref} className="tdt-pop" style={style} role="dialog" aria-label={title}>{title&&<div className="tdt-pop-title">{title}</div>}{children}</div>;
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

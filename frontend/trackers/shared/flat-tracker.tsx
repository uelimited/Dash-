"use client";
import ServicePicker from "./service-picker";
import TrackerExcel from "./tracker-excel";
import { validateFlat } from "./flat";
// Sheet page for flat trackers (Drawing, WMS …). Same look and behaviour as the TDS / Procurement sheets:
// summary chips, filters, grouped columns, click-anywhere cell editing, Save bar and an add / edit drawer.
import {useCallback,useEffect,useMemo,useRef,useState,type ReactNode} from "react";
import {X,Trash2,Pencil,ChevronDown} from "lucide-react";
import {type FlatField,type FlatItem,type FlatPayload,type FlatValues} from "./flat";
import {today,fmtDate,same,request,MoreContext,Clamp,Stat,Pick,Popover,Confirm,DateCellButton,Blank,MenuPopover,ValuePopover,SheetToolbar,SheetActions,SheetHeading,SheetColumnLinks,useUndo,useFullScreen,dateMax,draftStep,savedStep} from "./sheet-ui";
import {StatusRing,ServiceBars,type ChartStatus} from "./summary";
import "./sheet.css";
import "../procurement/procurement-tracker.css";

/** A sheet column: `key` makes it an editable field; `show` changes how the value looks; `calc` columns are worked out. */
/** A worked-out cell that can still be changed in the sheet: `get` reads the value, `set` writes it back to the real fields. `can` false = read-only for that row. */
export type FlatCalcEdit={kind:"date"|"select";label:string;options?:readonly string[];get:(v:FlatValues)=>string|null;set:(v:FlatValues,value:string|null)=>FlatValues;can?:(v:FlatValues)=>boolean};
export type FlatColumn={group:string;label:string;cls?:string;key?:string;show?:(v:FlatValues)=>ReactNode;calc?:(v:FlatValues,asOf:string)=>ReactNode;edit?:FlatCalcEdit};
/** A summary chip. With `match`, clicking it filters the sheet. */
export type FlatStat={label:string;tone:string;match:(v:FlatValues,asOf:string)=>boolean;filter?:boolean}|"gap";
export type FlatPick={label:string;options:readonly string[];match:(v:FlatValues,value:string)=>boolean};
export type FlatConfig={
  api:string; noun:string; heading:string; addLabel:string;
  emptyTitle:string;
  fields:FlatField[]; blank:()=>FlatValues;
  groupByService?:boolean;
  lead:{service:string;title:string;serviceLabel:string;titleLabel:string};
  columns:FlatColumn[]; stats:FlatStat[]; picks:FlatPick[];
  search:(v:FlatValues)=>string; searchHint:string;
  late?:(v:FlatValues,asOf:string)=>boolean;
  /** Worked-out values shown at the top of the drawer. */
  strip?:(v:FlatValues,asOf:string)=>ReactNode;
  docOf:(v:FlatValues)=>string;
  /** Fields kept in the database but not shown in the add / edit drawer. */
  hidden?:string[];
  /** Summary charts above the sheet. The pick named statusPick is replaced by the chart's status filter. */
  chart:{statusTitle:string;serviceTitle:string;statuses:ChartStatus[];statusOf:(v:FlatValues)=>string;
    done:(v:FlatValues)=>boolean;doneLabel:string;doneFoot:string;statusPick?:string;hideEmptyServices?:boolean};
};

type Pop={key:string;itemId:string;anchor:DOMRect};
const ALL_DONE="__done";
const plural=(label:string)=>{const w=label.toLowerCase();return w.endsWith("y")?w.slice(0,-1)+"ies":w.endsWith("s")?w:w+"s";};
type Row={item:FlatItem;v:FlatValues;n:number};
const toInput=(fields:FlatField[],i:FlatItem):FlatValues=>Object.fromEntries(fields.map(f=>[f.key,i[f.key]]));

export default function FlatTracker({config,projectId,onBack}:{config:FlatConfig;projectId:string;onBack?:()=>void}){
  const canEdit=true;
  const {fields,api}=config;
  const fieldOf=useCallback((key:string)=>fields.find(f=>f.key===key)!,[fields]);
  const [showWorkbook,setShowWorkbook]=useState(false);
  const [data,setData]=useState<FlatPayload|null>(null);
  const [error,setError]=useState("");
  const [search,setSearch]=useState("");
  // ?service=… selects the first filter (Service / Discipline); ?status=… selects the matching summary chip.
  const chart=config.chart,servicePick=config.picks[0];
  // A click on the project Overview opens the tracker with ?trade=<service>&status=<chart status>.
  const fromLink=(key:string)=>typeof window==="undefined"?"":new URLSearchParams(window.location.search).get(key)??"";
  const [picks,setPicks]=useState<Record<string,string>>(()=>{const t=fromLink("trade");return servicePick&&servicePick.options.includes(t)?{[servicePick.label]:t}:{};});
  const [status,setStatus]=useState(()=>{const s=fromLink("status");return s===ALL_DONE||chart.statuses.some(x=>x.key===s)?s:"";});
  const [stat,setStat]=useState("");
  const [drafts,setDrafts]=useState<Record<string,FlatValues>>({});
  const [saving,setSaving]=useState(false);
  const [pop,setPop]=useState<Pop|null>(null);
  const [editing,setEditing]=useState<{item:FlatItem|null;input:FlatValues}|null>(null);
  const [deleting,setDeleting]=useState<FlatItem|null>(null);
  const [message,setMessage]=useState("");
  const [more,setMore]=useState<{anchor:DOMRect;title:string;body:ReactNode}|null>(null);
  const sheet=useRef<HTMLDivElement>(null);
  // Group links under "All …": slide the sheet so the group starts right after the frozen columns.
  const [jump,setJump]=useState<{group:string;n:number}|null>(null);
  const jumpTo=(group:string)=>setJump(j=>({group,n:(j?.n??0)+1}));
  useEffect(()=>{
    if(!jump)return;
    const frame=requestAnimationFrame(()=>{
      const wrap=sheet.current,th=wrap?.querySelector<HTMLElement>(`th[data-group="${CSS.escape(jump.group)}"]`),lead=wrap?.querySelector<HTMLElement>("th.prt-g-lead");
      if(!wrap||!th)return;
      const left=wrap.scrollLeft+th.getBoundingClientRect().left-wrap.getBoundingClientRect().left-(lead?.offsetWidth??0);
      wrap.scrollTo({left:Math.max(0,left),behavior:"smooth"});
    });
    return()=>cancelAnimationFrame(frame);
  },[jump]);
  const undo=useUndo();
  const fullScreen=useFullScreen();
  const itemsRef=useRef<FlatItem[]>([]);

  const send=(method:string,body:unknown)=>request(`${api}?project=${encodeURIComponent(projectId)}`,method,body);
  const load=useCallback(async()=>{
    setError("");
    try{
      const res=await fetch(`${api}?project=${encodeURIComponent(projectId)}`,{cache:"no-store",credentials:"same-origin"});
      const body=await res.json();
      if(!res.ok)throw new Error(body.error||`${config.heading} could not be loaded.`);
      setData(body);setDrafts({});
    }catch(e:any){setError(e.message);}
  },[api,projectId,config.heading]);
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
  const serviceOptions=[...new Set([...(servicePick?.options??[]),...items.map(item=>String(item[config.lead.service]??"")).filter(Boolean)])];
  itemsRef.current=items;
  const asOf=today();
  // S. No. is the row's place in the sheet, so it always runs 1, 2, 3 … with no gaps after a delete.
  const rows=useMemo<Row[]>(()=>{
    const ordered=items.map(item=>({item,v:drafts[item.id]??toInput(fields,item)}));
    if(config.groupByService){
      const service=config.lead.service;
      ordered.sort((a,b)=>String(a.v[service]??"").localeCompare(String(b.v[service]??"")));
    }
    return ordered.map((row,index)=>({...row,n:index+1}));
  },[items,drafts,fields,config.groupByService,config.lead.service]);
  const statList=config.stats.filter((s):s is Exclude<FlatStat,"gap">=>s!=="gap");
  const activeStat=statList.find(s=>s.label===stat);
  const matches=(v:FlatValues)=>{
    const q=search.trim().toLowerCase();
    return config.picks.every(p=>!picks[p.label]||p.match(v,picks[p.label]))
      &&(!status||(status===ALL_DONE?chart.done(v):chart.statusOf(v)===status))
      &&(!activeStat||activeStat.match(v,asOf))
      &&(!q||config.search(v).toLowerCase().includes(q));
  };
  const shown=rows.filter(({v})=>matches(v));
  const scope=shown.map(row=>row.v);
  const servicesInScope=new Set(scope.map(v=>String(v[config.lead.service]??"")));

  const service=servicePick?picks[servicePick.label]??"":"";
  const setService=(v:string)=>servicePick&&setPicks(x=>({...x,[servicePick.label]:v}));
  const flip=(key:string)=>setStatus(s=>s===key?"":key);
  const filtered=!!search||!!stat||!!status||Object.values(picks).some(Boolean);
  const clear=()=>{setSearch("");setPicks({});setStat("");setStatus("");};

  function mutate(item:FlatItem,change:(v:FlatValues)=>FlatValues){
    const original=toInput(fields,item);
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
  }
  const setValue=(item:FlatItem,key:string,value:unknown)=>mutate(item,v=>({...v,[key]:value as FlatValues[string]}));
  function upsert(list:FlatItem[]){
    setData(d=>d&&({...d,items:list.reduce((acc,item)=>acc.some(x=>x.id===item.id)?acc.map(x=>x.id===item.id?item:x):[...acc,item],d.items)}));
  }
  const removeRow=(id:string)=>setData(d=>d&&({...d,items:d.items.filter(x=>x.id!==id)}));
  const saveCtx={send,current:()=>itemsRef.current,upsert};
  async function runUndo(){
    setError("");
    try{const label=await undo.undo();if(label)setMessage(`Undone: ${label}`);}catch(e:any){setError(e.message);}
  }
  async function saveAll(){
    if(!dirty)return;
    setSaving(true);setError("");
    try{
      const changes=Object.entries(drafts).map(([id,item])=>({id,version:items.find(i=>i.id===id)!.version,item}));
      const result=await send("PUT",{changes});
      upsert(result.items);setDrafts({});setMessage(`${result.items.length} ${result.items.length===1?"row":"rows"} saved`);
      undo.commit(changes.map(change=>change.id),true);
    }catch(e:any){setError(e.message);}finally{setSaving(false);}
  }
  const actions=data&&<SheetActions addLabel={config.addLabel}
      onAdd={canEdit&&data?.project?()=>setEditing({item:null,input:config.blank()}):undefined}
      dirty={dirty} saving={saving} onSave={()=>void saveAll()} onDiscard={()=>{setDrafts({});setPop(null);undo.clear();}}
      undo={canEdit?undo:undefined} onUndo={()=>void runUndo()} {...fullScreen}/>;
  const showMore=useCallback((anchor:DOMRect,title:string,body:ReactNode)=>setMore({anchor,title,body}),[]);

  if(error&&!data)return <div className="tdt-page"><div className="tdt-alert">{error}<button onClick={()=>void load()}>Retry</button></div></div>;
  if(!data)return <div className="tdt-page"><p className="tdt-muted">Loading {config.heading.toLowerCase()}…</p></div>;

  const popRow=pop&&rows.find(r=>r.item.id===pop.itemId);
  const isDirty=(r:Row,key:string)=>!!drafts[r.item.id]&&!same(r.v[key],r.item[key]);
  const openPop=(key:string,r:Row)=>(e:React.MouseEvent<HTMLElement>)=>{const el=e.currentTarget;setPop(p=>p&&p.key===key&&p.itemId===r.item.id?null:{key,itemId:r.item.id,anchor:el.getBoundingClientRect()});};

  /** One sheet cell. Editable cells react to a click anywhere inside them. */
  function cell(c:FlatColumn,r:Row){
    const id=`${c.group}-${c.label}`;
    if(c.calc){
      const shown=c.calc(r.v,asOf)??<span className="tdt-zero">—</span>;
      const e=c.edit;
      if(e&&canEdit&&(e.can?.(r.v)??true)){
        const value=e.get(r.v),dirty=!!drafts[r.item.id]&&value!==e.get(toInput(fields,r.item));
        const ecls=`${c.cls??""} tdt-edit tdt-fill${dirty?" tdt-dirty":""}`,label=`${e.label} · ${config.docOf(r.v)}`,body=value===null?<Blank/>:<span>{shown}</span>;
        if(e.kind==="date")return <td key={id} className={ecls}><DateCellButton value={value} max={dateMax(e.label)} label={`Set ${label}`} onPick={d=>mutate(r.item,v=>e.set(v,d))}>{body}</DateCellButton></td>;
        const key=`col:${id}`;
        return <td key={id} className={ecls}><button className="tdt-cellbtn" data-pop-trigger aria-label={`Edit ${label}`} aria-expanded={pop?.key===key&&pop.itemId===r.item.id} onClick={openPop(key,r)}>
          {body}<ChevronDown size={13} className="tdt-cell-hint"/></button></td>;
      }
      return <td key={id} className={`${c.cls??""} prt-calc`}>{shown}</td>;
    }
    const f=fieldOf(c.key!),value=r.v[f.key];
    const empty=value===null||value===""||value===false;
    const display=c.show?c.show(r.v):f.kind==="date"?(fmtDate(value as string|null)||"—"):f.kind==="longtext"?<span className="tdt-pre tdt-lines">{String(value??"")}</span>:String(value??"");
    const cls=`${c.cls??""} tdt-edit${isDirty(r,f.key)?" tdt-dirty":""}`;
    // The item's own details (first column group: drawing / method statement) are changed only from the Edit drawer.
    if(!canEdit||f.group===fields[0].group)return <td key={id} className={c.cls??""}>{empty&&f.kind!=="bool"?<span className="tdt-zero">—</span>:f.kind==="longtext"?<Clamp title={f.label}><span className="tdt-pre">{String(value)}</span></Clamp>:display}</td>;
    const label=`${f.label} · ${config.docOf(r.v)}`;
    const body=empty&&f.kind!=="bool"?<Blank/>:<span>{display}</span>;
    if(f.kind==="date")return <td key={id} className={`${cls} tdt-fill`}><DateCellButton value={value as string|null} max={dateMax(f.label)} label={`Set ${label}`} onPick={d=>setValue(r.item,f.key,d)}>{body}</DateCellButton></td>;
    if(f.kind==="bool")return <td key={id} className={`${cls} tdt-fill`}><button className="tdt-cellbtn" aria-pressed={!!value} aria-label={`${f.label} for ${config.docOf(r.v)}`} onClick={()=>setValue(r.item,f.key,!value)}>{display}</button></td>;
    return <td key={id} className={`${cls} tdt-fill`}><button className="tdt-cellbtn" data-pop-trigger aria-label={`Edit ${label}`} aria-expanded={pop?.key===f.key&&pop.itemId===r.item.id} onClick={openPop(f.key,r)}>
      {body}{f.kind==="select"?<ChevronDown size={13} className="tdt-cell-hint"/>:<Pencil size={12} className="tdt-cell-hint"/>}</button></td>;
  }

  const workbookColumns=showWorkbook?data?.workbook?.columns??[]:[];
  const groups=config.columns.reduce<{name:string;span:number}[]>((acc,c)=>{const last=acc.at(-1);if(last?.name===c.group)last.span++;else acc.push({name:c.group,span:1});return acc;},[]);
  if(workbookColumns.length)groups.push({name:"Workbook",span:workbookColumns.length});
  const leadField=(key:string)=>fieldOf(key);

  return <MoreContext.Provider value={showMore}><div className="tdt-page">
    <SheetToolbar onBack={onBack}/>

    {error&&<div className="tdt-alert" role="alert">{error}<button onClick={()=>setError("")} aria-label="Dismiss"><X size={14}/></button></div>}
    {message&&<div className="tdt-toast" role="status">{message}</div>}

    <div className="register-dashboard">
      <div className="register-scope">
        <div className="register-scope-options">
          {config.picks.filter(p=>p.label!==chart.statusPick).map(p=><label key={p.label}><span>{p.label}</span><select aria-label={`${p.label} filter`} value={picks[p.label]??""} onChange={e=>setPicks(x=>({...x,[p.label]:e.target.value}))}><option value="">All {plural(p.label)}</option>{(p===servicePick?serviceOptions:p.options).map(o=><option key={o}>{o}</option>)}</select></label>)}
          <label><span>Status</span><select aria-label="Status filter" value={status} onChange={e=>setStatus(e.target.value)}><option value="">All statuses</option>{chart.statuses.map(x=><option key={x.key} value={x.key}>{x.label}</option>)}<option value={ALL_DONE}>All {chart.doneLabel}</option></select></label>
          {filtered&&<button className="clear-filters" onClick={clear}>Clear all filters</button>}
        </div>
      </div>

      <div className="register-charts">
        <StatusRing title={chart.statusTitle} subtitle={`${rows.length} ${config.noun}s · all services`} statuses={chart.statuses} items={rows.map(row=>row.v)} statusOf={chart.statusOf}
          done={chart.done} doneLabel={chart.doneLabel} active={status} onPick={flip} onAll={()=>setStatus("")} allKey={ALL_DONE} foot={chart.doneFoot}/>
        {servicePick&&<ServiceBars title={chart.serviceTitle} subtitle={`Filtered items · select a status segment`} services={chart.hideEmptyServices?serviceOptions.filter(value=>servicesInScope.has(value)):serviceOptions} statuses={chart.statuses} items={scope}
          serviceOf={v=>String(v[config.lead.service]??"")} statusOf={chart.statusOf} done={chart.done} doneLabel={chart.doneLabel.replace(/^./,c=>c.toUpperCase())} service={service}
          onService={v=>setService(service===v?"":v)} onSegment={(svc,st)=>{setService(svc);setStatus(st);}} onAll={()=>{setService("");setStatus("");}} foot="Bars follow the other filters and search"/>}
      </div>

      <section className={`surface complete-tracker tdt-register${fullScreen.full?" tdt-full":""}`}>
        <SheetHeading title={`All ${config.noun}s`} rowLabel={`${config.noun}s`} shown={shown.length} total={items.length}
          filtered={filtered} search={search} onSearch={setSearch} placeholder={config.searchHint} actions={actions}/>
        {!!data.workbook?.columns.length&&<button className="btn" type="button" aria-pressed={showWorkbook}
          onClick={()=>setShowWorkbook(value=>!value)}>{showWorkbook?"Hide workbook columns":"Show workbook columns"}</button>}
        <SheetColumnLinks groups={groups} onJump={jumpTo}/>
        <div className="tdt-sheet-wrap" ref={sheet}>
          <table className="tdt-sheet prt-sheet">
            <thead>
              <tr className="prt-groups">
                <th colSpan={3} className="tdt-sticky prt-g-lead"/>
                {groups.map((g,i)=><th key={i} colSpan={g.span} data-group={g.name} className={`prt-g prt-g${i%6}`}>{g.name}</th>)}
              </tr>
              <tr className="prt-cols">
                <th className="tdt-c-sno tdt-sticky">S. No.</th><th className="tdt-c-svc tdt-sticky">{config.lead.serviceLabel}</th><th className="tdt-c-desc tdt-sticky">{config.lead.titleLabel}</th>
                {config.columns.map(c=><th key={`${c.group}-${c.label}`} className={c.cls}>{c.label}</th>)}
              {workbookColumns.map(column=><th key={column.key} title={column.group}>{column.label}</th>)}
              </tr>
            </thead>
            <tbody>
              {shown.map(r=>{
                const late=config.late?.(r.v,asOf);
                const svc=leadField(config.lead.service),title=leadField(config.lead.title);
                return <tr key={r.item.id} className={`${late?"tdt-late":""}${drafts[r.item.id]?" tdt-row-dirty":""}`}>
                  <td className="tdt-c-sno tdt-sticky"><div className="tdt-sno"><span>{r.n}</span>{canEdit&&<span className="tdt-row-actions">
                    <button onClick={()=>setEditing({item:r.item,input:r.v})} aria-label={`Edit ${config.docOf(r.v)}`} title="Edit all fields"><Pencil size={12}/></button></span>}</div></td>
                  <td className="tdt-c-svc tdt-sticky"><span className="tdt-svc">{String(r.v[svc.key]??"")}</span></td>
                  <td className="tdt-c-desc tdt-sticky"><Clamp title={config.docOf(r.v)} lines={2}>{String(r.v[title.key]??"")}</Clamp></td>
                  {config.columns.map(c=>cell(c,r))}
                  {workbookColumns.map(column=><td key={column.key}>{data.workbook?.cells[r.item.id]?.[column.key]??"—"}</td>)}
                </tr>;
              })}
            </tbody>
          </table>
          {!shown.length&&<div className="tdt-none">{items.length ? "No items match these filters." : config.emptyTitle}</div>}
        </div>
        <TrackerExcel name={data.project?.code + " - " + config.heading} columns={fields.filter(f=>!config.hidden?.includes(f.key))} rows={items}
          importer={canEdit&&config.api.endsWith("/trackers/wms") ? {
            parse: row=>validateFlat(fields,row,"method statement"),
            save: async item=>{await send("POST",{projectId,item});},
            refresh: load,
          } : undefined}/>
      </section>
    </div>

    {pop&&popRow&&(()=>{
      const close=()=>setPop(null);
      const col=pop.key.startsWith("col:")?config.columns.find(c=>`col:${c.group}-${c.label}`===pop.key):undefined;
      if(col?.edit){const e=col.edit;return <MenuPopover key={`${pop.key}-${pop.itemId}`} anchor={pop.anchor} title={e.label} options={e.options??[]} current={e.get(popRow.v)}
        onPick={o=>mutate(popRow.item,v=>e.set(v,o))} onClose={close}/>;}
      const f=fieldOf(pop.key);
      if(f.kind==="select")return <MenuPopover key={`${pop.key}-${pop.itemId}`} anchor={pop.anchor} title={f.label} options={f.required?f.options!:[...f.options!,null]} current={popRow.v[f.key] as string|null}
        onPick={o=>setValue(popRow.item,f.key,o)} onClose={close}/>;
      return <ValuePopover key={`${pop.key}-${pop.itemId}`} anchor={pop.anchor} title={f.label} kind={f.kind==="int"?"int":f.kind==="longtext"?"longtext":"text"} max={f.max} value={popRow.v[f.key]}
        onApply={v=>{setValue(popRow.item,f.key,v);close();}} onClose={close}/>;
    })()}

    {deleting&&<Confirm title={`Delete ${config.docOf(toInput(fields,deleting))}?`} text={`This ${config.noun} will be removed from the ${config.heading.toLowerCase()}. This cannot be undone.`}
      onCancel={()=>setDeleting(null)} onConfirm={async()=>{
        await send("DELETE",{id:deleting.id,version:deleting.version});
        removeRow(deleting.id);undo.clear();
        setDrafts(d=>{const c={...d};delete c[deleting.id];return c;});
        setDeleting(null);setMessage("Item deleted");
      }}/>}

    {more&&<Popover anchor={more.anchor} width={400} title={more.title} onClose={()=>setMore(null)}><div className="tdt-more-body">{more.body}</div></Popover>}

    {editing&&data.project&&<Editor serviceOptions={serviceOptions} config={config} projectId={data.project.id} editing={editing} canEdit={canEdit} asOf={asOf} send={send} onClose={()=>setEditing(null)}
      onDelete={editing.item?()=>{const item=editing.item!;setEditing(null);setDeleting(item);}:undefined}
      onSaved={(item,msg)=>{
        if(editing.item){
          undo.commit([item.id]);
          undo.push(savedStep(saveCtx,`edit of ${config.docOf(toInput(fields,item))}`,item.id,editing.input));
        }
        upsert([item]);setDrafts(d=>{const c={...d};delete c[item.id];return c;});setEditing(null);setMessage(msg);}}/>}
  </div></MoreContext.Provider>;
}

function Editor({serviceOptions,config,projectId,editing,canEdit,asOf,send,onClose,onSaved,onDelete}:{serviceOptions:readonly string[];onDelete?:()=>void;config:FlatConfig;projectId:string;editing:{item:FlatItem|null;input:FlatValues};canEdit:boolean;asOf:string;send:(m:string,b:unknown)=>Promise<any>;onClose:()=>void;onSaved:(item:FlatItem,msg:string)=>void}){
  const [form,setForm]=useState<FlatValues>({...editing.input});
  const [busy,setBusy]=useState(false),[error,setError]=useState("");
  const isNew=!editing.item,readOnly=!canEdit;
  useEffect(()=>{const esc=(e:KeyboardEvent)=>{if(e.key==="Escape")onClose();};document.addEventListener("keydown",esc);return()=>document.removeEventListener("keydown",esc);},[onClose]);
  const set=(key:string,value:FlatValues[string])=>setForm(f=>({...f,[key]:value}));
  const visible=config.fields.filter(f=>!config.hidden?.includes(f.key));
  const sections=[...new Set(visible.map(f=>f.group))];

  async function save(){
    setBusy(true);setError("");
    try{
      const result=isNew?await send("POST",{projectId,item:form}):await send("PATCH",{id:editing.item!.id,version:editing.item!.version,item:form});
      onSaved(result.item,isNew?"Item added":"Changes saved");
    }catch(e:any){setError(e.message);}finally{setBusy(false);}
  }

  return <div className="tdt-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)onClose();}}>
    <aside className="tdt-drawer" role="dialog" aria-modal="true" aria-label={isNew?config.addLabel:`Edit ${config.noun}`}>
      <div className="tdt-drawer-head">
        <div><p className="tdt-muted">{isNew?`New ${config.noun}`:config.docOf(editing.input)}</p><h2>{isNew?config.addLabel:String(editing.input[config.lead.title]??"")}</h2></div>
        <button onClick={onClose} aria-label="Close"><X size={18}/></button>
      </div>
      <div className="tdt-drawer-body">
        {config.strip&&<div className="prt-calc-strip">{config.strip(form,asOf)}</div>}
        <fieldset disabled={readOnly||busy}>
          {sections.map(section=><div key={section} className="prt-section">
            <h3>{section}</h3>
            <div className="tdt-form">
              {visible.filter(f=>f.group===section).map(f=>{
                const v=form[f.key] as any;
                const wide=f.kind==="longtext"||f.key===config.lead.title;
                if(f.kind==="bool")return <label key={f.key} className="tdt-check"><input type="checkbox" checked={!!v} onChange={e=>set(f.key,e.target.checked)}/><span>{f.label}</span></label>;
                return <label key={f.key} className={wide?"wide":""}><span>{f.label}{f.required&&" *"}</span>
                  {f.key===config.lead.service?<ServicePicker value={String(v??"")} options={serviceOptions} label={config.lead.serviceLabel} onChange={value=>set(f.key,value)}/>:f.kind==="select"?<select value={v??""} onChange={e=>set(f.key,e.target.value||null)}>{!f.required&&<option value="">—</option>}{f.options!.map(o=><option key={o}>{o}</option>)}</select>
                  :f.kind==="longtext"?<textarea rows={3} value={v??""} maxLength={f.max} onChange={e=>set(f.key,e.target.value)}/>
                  :f.kind==="date"?<input type="date" value={v??""} max={dateMax(f.label)} onChange={e=>set(f.key,e.target.value||null)}/>
                  :f.kind==="int"?<input type="number" min={0} step={1} value={v??""} onChange={e=>set(f.key,e.target.value===""?null:Number(e.target.value))}/>
                  :<input type="text" value={v??""} maxLength={f.max} onChange={e=>set(f.key,e.target.value)}/>}
                </label>;
              })}
            </div>
          </div>)}
        </fieldset>
      </div>
      <div className="tdt-drawer-foot">
        {error&&<p className="tdt-error" role="alert">{error}</p>}
        {readOnly?<span className="tdt-muted">View only.</span>:<>
          {onDelete&&<button className="tdt-link tdt-delete" onClick={onDelete} disabled={busy}><Trash2 size={13}/>Delete {config.noun}</button>}
          <span className="tdt-spacer"/>
          <button className="tdt-secondary" onClick={onClose} disabled={busy}>Cancel</button>
          <button className="tdt-primary" onClick={()=>void save()} disabled={busy}>{busy?"Saving…":isNew?config.addLabel:"Save changes"}</button>
        </>}
      </div>
    </aside>
  </div>;
}

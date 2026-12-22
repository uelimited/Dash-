"use client";

import { useSearchParams } from "next/navigation";
import ProjectControl from "@/components/project-control";
import {useEffect,useMemo,useRef,useState} from 'react';
import {Plus,CalendarDays,ChevronDown,X,Paperclip,Trash2} from 'lucide-react';
import {dateLabel} from '@/lib/project';
import {workspaceRequest} from '@/lib/local-workspace';
import {indiaToday,overdue,delayRequired,shiftDay,weekStart,weekLabel,targetWeek,visibleInWeek,targetCategories,weeklyTargetCategory,weeklyTrackerRows,targetRegisterRule,targetRegisterRows,procurementStageAtLeast,type TargetCategory,type MonthlyTask,type Proof} from '@/lib/monthly';
import {registerDateTargets} from '@/lib/register-date-targets';
import PlannedProgress from "./planned-progress";
import TrackerExcel from "@/sidebar/trackers/shared/tracker-excel";
import type {PageProps} from '@/sidebar/page-navigation';

const exportColumns = [
  { key: "week", label: "Week of" },
  { key: "category", label: "Category" },
  { key: "name", label: "Task" },
  { key: "trade", label: "Trade" },
  { key: "location", label: "Location" },
  { key: "manager", label: "Assignee" },
  { key: "assigneeEmail", label: "Assignee email" },
  { key: "start", label: "Start date" },
  { key: "originalDue", label: "Original due date" },
  { key: "due", label: "Due date" },
  { key: "target", label: "Target quantity" },
  { key: "done", label: "Completed quantity" },
  { key: "unit", label: "Unit" },
  { key: "status", label: "Status" },
  { key: "source", label: "Source" },
];

function WeeklyTargetsPage({p}:PageProps){
  const canEdit=true;
 const searchParams = useSearchParams();
 const requestedWeek = searchParams.get("week");
 const showPlan = searchParams.get("tab") === "plan";
 const [today,setToday]=useState(indiaToday),[week,setWeek]=useState(() => weekStart(requestedWeek && /^\d{4}-\d{2}-\d{2}$/.test(requestedWeek) && Number.isFinite(Date.parse(requestedWeek)) ? requestedWeek : indiaToday())),[manager,setManager]=useState('All managers'),[filter,setFilter]=useState('All work'),[search,setSearch]=useState('');
 const [selection,setSelection]=useState<MonthlyTask|null>(null),[mode,setMode]=useState(''),[draft,setDraft]=useState<any>({}),[proof,setProof]=useState<Proof[]>([]),[link,setLink]=useState(''),[busy,setBusy]=useState(false),[reading,setReading]=useState(false),[error,setError]=useState('');
 const dialog=useRef<HTMLDialogElement>(null);
 const savedIds=useMemo(()=>new Set(p.monthly.map(task=>task.id)),[p.monthly]);
 const tasks=useMemo(()=>[...p.monthly as MonthlyTask[],...registerDateTargets(p)],[p]);
 const [openedWeeks,setOpenedWeeks]=useState<Record<string,boolean>>({});
 const [visibleCounts,setVisibleCounts]=useState<Record<string,number>>({});
 const assignmentForm=mode==='create'||mode==='edit';
 const [directoryField,setDirectoryField]=useState<'manager'|'assigneeEmail'|null>(null);
 const directoryQuery=directoryField?String(draft[directoryField]??'').trim():'';
 const [directory,setDirectory]=useState<{query:string;people:{email:string;display_name:string}[]}>({query:'',people:[]});
 useEffect(()=>{
  if(!assignmentForm||directoryQuery.length<2)return;
  const controller=new AbortController();
  const timer=window.setTimeout(async()=>{
   try{
    const query=new URLSearchParams({q:directoryQuery});
    const response=await fetch('/dash-api/employee-directory?'+query,{cache:'no-store',signal:controller.signal});
    if(!response.ok)return;
    const {people}=await response.json();
    if(!controller.signal.aborted)setDirectory({query:directoryQuery,people});
   }catch{
    if(!controller.signal.aborted)setDirectory({query:directoryQuery,people:[]});
   }
  },200);
  return ()=>{window.clearTimeout(timer);controller.abort();};
 },[assignmentForm,directoryQuery]);
 const suggestions=directory.query===directoryQuery?directory.people:[];
 function selectEmployee(person:{email:string;display_name:string}){
  setDraft((current:any)=>({...current,manager:person.display_name,assigneeEmail:person.email}));
  setDirectoryField(null);
 }
 function employeeField(key:'manager'|'assigneeEmail',label:string){
  return <div style={{position:'relative'}} onBlur={e=>{
   if(!e.currentTarget.contains(e.relatedTarget))setDirectoryField(null);
  }} onKeyDown={e=>{
   if(e.key==='Escape'&&directoryField){e.preventDefault();e.stopPropagation();setDirectoryField(null);}
  }}>
   <label>{label}<input required={key==='manager'} type={key==='assigneeEmail'?'email':'text'} maxLength={key==='manager'?150:254}
    value={draft[key]||''} autoComplete="off" onFocus={()=>setDirectoryField(key)} onChange={e=>{field(key,e.target.value);setDirectoryField(key);}}/></label>
   {directoryField===key&&suggestions.length>0&&<div role="group" aria-label="Employee suggestions" style={{position:'absolute',zIndex:5,top:'100%',left:0,right:0,background:'white',border:'1px solid #dbe2ec',borderRadius:8,maxHeight:210,overflowY:'auto',boxShadow:'0 4px 12px #0002'}}>
    {suggestions.map(person=><button type="button" key={person.email} className="tdt-secondary small"
     style={{width:'100%',textAlign:'left',whiteSpace:'normal',overflowWrap:'anywhere'}} onClick={()=>selectEmployee(person)}>{person.display_name} · {person.email}</button>)}
   </div>}
  </div>;
 }
 useEffect(()=>{const t=setInterval(()=>setToday(indiaToday()),30000);return()=>clearInterval(t);},[]);
 useEffect(()=>{if(mode&&(mode==='details'||canEdit)){if(!dialog.current?.open)dialog.current?.showModal();}else dialog.current?.close();},[mode,canEdit]);
 function open(action:string,t?:MonthlyTask,category:TargetCategory=t?weeklyTargetCategory(t.category):targetCategories[0],planningWeek=t?targetWeek(t):week){
  if(action!=='details'&&!canEdit)return;
  setDirectoryField(null);
  setSelection(t?structuredClone(t):null);
  setMode(action);setError('');setProof([]);setLink('');
  setDraft({
   actor:'',name:t?.name??'',manager:t?.manager==='Unassigned'?'':t?.manager??'',assigneeEmail:t?.assigneeEmail??'',
   location:t?.location??p.location??'',trade:t?.trade??p.trades[0]??'',target:t?.target??1,unit:t?.unit??'Nos',category,
   week:planningWeek,start:t?.start??(planningWeek===weekStart(today)?today:planningWeek),due:t?.due??shiftDay(planningWeek,6),
   done:t?.done??0,status:t?.status==='Submitted for review'?'Submitted for review':'In progress',
   note:'',help:'',proposed:'',decision:'Approve completion',registerRowId:'',
   registerStatus:targetRegisterRule(category)?.defaultStatus??'',
  });
 }
 const field=(k:string,v:any)=>setDraft((d:any)=>({...d,[k]:v}));
 async function files(list:FileList|null){if(!list)return;setReading(true);setError('');try{if(proof.length+list.length>3)throw Error('Use up to three pieces of proof per update.');const added:Proof[]=[];for(const file of Array.from(list)){if(file.size>512*1024||!['image/png','image/jpeg','image/webp','application/pdf'].includes(file.type))throw Error('Choose a JPG, PNG, WebP or PDF file up to 512 KB. Larger files can be added as links.');const url=await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=reject;reader.readAsDataURL(file);});added.push({name:file.name,url});}setProof(x=>[...x,...added]);}catch(e){setError((e as Error).message);}finally{setReading(false);}}
 function addLink(){try{const u=new URL(link);if(!['http:','https:'].includes(u.protocol)||u.username||u.password)throw Error();if(proof.length>=3)throw Error();setProof(x=>[...x,{name:u.hostname+' document',url:u.href}]);setLink('');setError('');}catch{setError('Enter a valid http/https link. Up to three pieces of proof are allowed.');}}
 const creationRule=targetRegisterRule(draft.category);
 const registerOptions=creationRule?weeklyTrackerRows(p,draft.category).filter(row=>row.trade===draft.trade):[];
 function chooseRegisterRow(id:string){
  const row=registerOptions.find(option=>option.id===id);
  setDraft((previous:any)=>({...previous,registerRowId:id,
   name:previous.name||String(row?.name||'').slice(0,250),
   manager:previous.manager||String(row?.owner||'').slice(0,150),
  }));
 }

 function linkedRegister(task:MonthlyTask){
  const rule=targetRegisterRule(task.category);
  if(!rule||!task.registerLink)return;
  const row=targetRegisterRows(p,rule.section,task.trade).find(row=>row.id===task.registerLink?.rowId);
  return {rule,row,status:task.registerLink.status};
 }

 async function complete(task:MonthlyTask){
  if(busy||task.status==='Completed')return;
  const linked=linkedRegister(task);
  if(linked&&!linked.row){setError('The linked register row is no longer available.');return;}
  const current=linked?.row?.[linked.rule.field];
  const alreadyReached=linked&&(current===linked.status||linked.rule.section==='procurement'&&procurementStageAtLeast(current,linked.status));
  const update=linked&&!alreadyReached?` Set ${linked.rule.label} status for “${linked.row?.name}” to ${linked.status}.`:'';
  if(!window.confirm(`Complete and lock “${task.name}”?${update}`))return;
  setBusy(true);
  setError('');
  try{
   const response=await workspaceRequest({method:'PATCH',body:JSON.stringify({
    projectId:p.id,section:'monthly',action:'complete',id:task.id,expected:task,
    expectedRegisterStatus:current??null,
   })});
   if(!response.ok)throw Error((await response.json()).error);
  }catch(error){setError(error instanceof Error?error.message:'The target could not be completed.');}
  finally{setBusy(false);}
 }

 async function save(){const targetId=selection?.id||crypto.randomUUID();const linked=selection?linkedRegister(selection):undefined;setBusy(true);setError('');try{if(link.trim())throw Error('Click Add link to attach the evidence link before saving.');const response=await workspaceRequest({method:'PATCH',body:JSON.stringify({projectId:p.id,section:'monthly',action:mode,id:targetId,expected:selection,expectedRegisterStatus:linked?.row?.[linked.rule.field]??null,values:{...draft,target:Number(draft.target),done:Number(draft.done),proof,...(mode==='create'&&draft.registerRowId?{registerLink:{rowId:draft.registerRowId,status:draft.registerStatus}}:{})}})});const result=await response.json();if(!response.ok)throw Error(result.error);
 const saved=assignmentForm?result.workspace?.projects.find((project:{id:string})=>project.id===p.id)?.monthly.find((task:MonthlyTask)=>task.id===targetId):undefined;
 if(saved)open('details',saved);else setMode('');}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 async function remove(t:MonthlyTask){if(busy||!window.confirm(`Delete “${t.name}” and its target history? The tracker row will be kept.`))return;setBusy(true);setError('');try{const r=await workspaceRequest({method:'DELETE',body:JSON.stringify({projectId:p.id,section:'monthly',id:t.id,expected:t})});const d=await r.json();if(!r.ok)throw Error(d.error);setMode('');}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 const orderedTasks=useMemo(()=>[...tasks].sort((a,b)=>a.due.localeCompare(b.due)||a.name.localeCompare(b.name)),[tasks]);
 const exportRows=useMemo(()=>orderedTasks
  .map(task=>({...task,week:targetWeek(task),category:weeklyTargetCategory(task.category),source:task.automatic?'From register':'Manual'}))
  .sort((a,b)=>a.week.localeCompare(b.week)||targetCategories.indexOf(a.category)-targetCategories.indexOf(b.category)),[orderedTasks]);
 const weekly=orderedTasks.filter(t=>visibleInWeek(t,week));
 const matches=(t:MonthlyTask)=>(manager==='All managers'||t.manager===manager)
  &&(!search.trim()||`${t.name} ${t.location} ${t.trade}`.toLowerCase().includes(search.trim().toLowerCase()))
  &&(filter==='All work'||filter==='Overdue'&&overdue(t,today)||filter==='Delay report required'&&delayRequired(t,today)||t.status===filter);
 const currentRows=weekly.filter(t=>targetWeek(t)===week&&matches(t));
 const carriedRows=weekly.filter(t=>targetWeek(t)<week&&matches(t));
 const history=new Map<string,MonthlyTask[]>();
 for(const task of orderedTasks){
  const original=targetWeek(task);
  if(original>=week||!matches(task))continue;
  const list=history.get(original);
  if(list)list.push(task);else history.set(original,[task]);
 }
 const previousWeeks=[...history.keys()].sort((a,b)=>b.localeCompare(a));
 const caption=(t:MonthlyTask)=>delayRequired(t,today)?'Delay report required':overdue(t,today)?'Overdue':t.status;
 function evidence(items:Proof[]){return items.map((e,i)=><a key={i} href={e.url} download={e.url.startsWith('data:')?e.name:undefined} target={e.url.startsWith('data:')?undefined:'_blank'} rel="noopener noreferrer"><Paperclip size={12}/>{e.name}</a>);}
 function checklist(list:MonthlyTask[],planningWeek:string,showEmpty:boolean){
  return <div className="weekly-checklist-grid">{targetCategories.map(category=>{
   const entries=list.filter(t=>weeklyTargetCategory(t.category)===category);
   if(!entries.length&&!showEmpty)return null;
   const groupKey=week+'/'+planningWeek+'/'+category+'/'+showEmpty;
   const limit=visibleCounts[groupKey]??25;
   return <details className="weekly-category" key={category} open>
    <summary><ChevronDown size={15}/><h3>{category}</h3><span>{entries.filter(t=>t.status==='Completed').length}/{entries.length}</span></summary>
    <ul>{entries.slice(0,limit).map(t=><li key={t.id} className={t.status==='Completed'?'weekly-task done':'weekly-task'}>
     <input type="checkbox" aria-label={`Complete ${t.name}`} checked={t.status==='Completed'} disabled={busy||t.status==='Completed'} onChange={e=>{if(e.target.checked)void complete(t);}}/>
     <div><button type="button" className="weekly-task-title" onClick={()=>open('details',t)}>{t.name}</button>
      <div className="weekly-task-meta"><time dateTime={t.due} className={overdue(t,today)?'late':''}>{dateLabel(t.due)}</time>
       {t.manager!=='Unassigned'&&<span>{t.manager}</span>}{t.target>1&&<span>{t.done}/{t.target} {t.unit}</span>}
       {t.automatic&&<span>From register</span>}
       {targetWeek(t)<week&&visibleInWeek(t,week)&&t.status!=='Completed'&&<span className="weekly-carry">Carried forward</span>}
       {t.status==='Blocked'&&<span>Blocked</span>}</div>
     </div>
     <div className="weekly-checklist-actions">
      {!savedIds.has(t.id)&&t.status!=='Completed'&&<button className="btn" type="button" onClick={()=>open('edit',t)}>Set target</button>}
      <button className="icon-button" type="button" disabled={busy} onClick={()=>void remove(t)} aria-label={`Delete target ${t.name}`}><Trash2 size={14}/></button>
     </div>
    </li>)}</ul>
    {!entries.length&&<p className="weekly-no-targets">No targets</p>}
    {entries.length>limit&&<button type="button" className="weekly-add" onClick={()=>setVisibleCounts(counts=>({...counts,[groupKey]:limit+25}))}>Show more targets</button>}
    {showEmpty&&canEdit&&<button type="button" className="weekly-add" onClick={()=>open('create',undefined,category,planningWeek)}><Plus size={14}/>Add target</button>}
   </details>;
  })}</div>;
 }
 return <div className="monthly-register weekly-board">
  <div className="weekly-selector" role="group" aria-label="Planning week">
   <button className="btn" type="button" onClick={()=>setWeek(value=>shiftDay(value,-7))}>Previous week</button>
   <label>Week of <input aria-label="Week of" type="date" value={week} onChange={e=>{if(e.target.value)setWeek(weekStart(e.target.value));}}/></label>
   <button className="btn" type="button" onClick={()=>setWeek(value=>shiftDay(value,7))}>Next week</button>
   <div className="weekly-toolbar-actions">
    <TrackerExcel name={p.code+"-weekly-targets"} worksheetName="Weekly Targets"
      className="weekly-export" columns={exportColumns} rows={exportRows}/>
    <button className="btn primary weekly-set" type="button" onClick={()=>open('create')}><Plus size={15}/>Set target</button>
   </div>
  </div>
  {!mode&&error&&<p role="alert" className="form-error">{error}</p>}
  {showPlan ? <PlannedProgress tasks={tasks} week={week} today={today}/> : <>
  <div className="stock-filters weekly-global-filters"><input aria-label="Search assigned work" placeholder="Search work or location" value={search} onChange={e=>setSearch(e.target.value)}/><select aria-label="Project manager" value={manager} onChange={e=>setManager(e.target.value)}><option>All managers</option>{[...new Set(tasks.map(t=>t.manager))].sort().map(n=><option key={n}>{n}</option>)}</select><select aria-label="Work status" value={filter} onChange={e=>setFilter(e.target.value)}>{['All work','Not started','In progress','Blocked','Submitted for review','Completed','Overdue','Delay report required'].map(s=><option key={s}>{s}</option>)}</select></div>
  <details className="surface weekly-week" key={week} open>
   <summary><CalendarDays size={18}/><div><h2>{week===weekStart(today)?'Current week':'Selected week'}</h2><span>{weekLabel(week)}</span></div><span>{currentRows.length} targets</span><ChevronDown size={17}/></summary>
   {checklist(currentRows,week,true)}
   {carriedRows.length>0&&<details className="weekly-carried" open><summary>Carried into this week · {carriedRows.length}</summary>{checklist(carriedRows,week,false)}</details>}
  </details>
  <h2 className="weekly-previous-heading">Previous weeks’ targets</h2>
  {previousWeeks.map(previous=>{
   const list=history.get(previous)!;
   const carried=list.filter(t=>t.status!=='Completed'&&visibleInWeek(t,week)).length;
   const key=week+'/'+previous;
   return <details className="surface weekly-week" key={key} onToggle={e=>{
    const expanded=e.currentTarget.open;
    setOpenedWeeks(current=>current[key]===expanded?current:{...current,[key]:expanded});
   }}>
    <summary><CalendarDays size={18}/><div><h2>{weekLabel(previous)}</h2><span>{list.length} targets{carried?` · ${carried} carried forward`:''}</span></div><ChevronDown size={17}/></summary>
    {openedWeeks[key]&&checklist(list,previous,false)}
   </details>;
  })}
  {!previousWeeks.length&&<p className="weekly-no-targets">No targets from previous weeks.</p>}
  </>}
 <dialog ref={dialog} className="monthly-dialog" onCancel={e=>{e.preventDefault();if(!busy&&!reading)setMode('');}}><div className="stock-editor-heading"><div><p>{p.name}</p><h2>{mode==='create'?'Set weekly target':mode==='edit'?(selection&&savedIds.has(selection.id)?'Edit target':'Set weekly target'):mode==='details'?selection?.name:mode==='progress'?'Update progress':mode==='delay'?'Report delay':'Planning review'}</h2></div><button aria-label="Close target editor" disabled={busy||reading} onClick={()=>setMode('')}><X size={20}/></button></div>
 {mode==='details'&&selection?<><div className="monthly-detail"><p><b>{selection.manager}</b> · {selection.trade} · {selection.location||'No location'}</p>{selection.assigneeEmail&&<p>{selection.assigneeEmail}</p>}<p>{weeklyTargetCategory(selection.category)} · Week of {targetWeek(selection)} · Start: {selection.start}</p><p>Due: <b>{selection.due}</b> · Original deadline: {selection.originalDue}</p><p>Progress: <b>{selection.done} / {selection.target} {selection.unit}</b></p><p>{caption(selection)}{selection.status==='Completed'?' · Locked':''}</p>{selection.registerLink&&<p>{targetRegisterRule(selection.category)?.label}: {linkedRegister(selection)?.row?.name??'Row unavailable'} → {selection.registerLink.status}</p>}{selection.delay&&<div className="monthly-access"><b>Delay report · {selection.delay.decision}</b><p>{selection.delay.reason}</p><p>Help required: {selection.delay.help}</p><p>Proposed date: {selection.delay.proposed}</p></div>}</div>{canEdit&&<div className="monthly-buttons">
 {selection.status!=='Completed'&&<button type="button" className="btn primary" onClick={()=>open('edit',selection)}>Edit target</button>}
 {savedIds.has(selection.id)&&selection.status!=='Completed'&&<><button className="btn primary" onClick={()=>open('progress',selection)}>Update progress</button><button className="btn" onClick={()=>open('delay',selection)}>Report delay</button><button className="btn" onClick={()=>open('review',selection)}>Planning review</button></>}<button className="btn" disabled={busy} onClick={()=>void remove(selection)}>Delete target</button></div>}<h3 className="monthly-timeline-title">Updates and proof</h3><div className="monthly-timeline">{[...selection.events].reverse().map(e=><article key={e.id}><b>{e.kind}</b><small>{e.actor} · {new Date(e.date).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})}</small><p>{e.note}</p><div className="monthly-proof">{evidence(e.proof)}</div></article>)}</div></>:<form onSubmit={e=>{e.preventDefault();void save();}}><fieldset disabled={busy||reading}>
 <label>{assignmentForm||mode==='review'?'Planning team member name':'Updated by (your name)'}<input required maxLength={150} value={draft.actor||''} onChange={e=>field('actor',e.target.value)}/></label>
 {assignmentForm?<><label>Work description<input required maxLength={250} value={draft.name} onChange={e=>field('name',e.target.value)}/></label>{mode==='create'&&<div><label htmlFor="weekly-target-category">Category</label><select id="weekly-target-category" value={draft.category} onChange={event=>{
 const category=event.target.value as TargetCategory;
 setDraft((previous:any)=>({...previous,category,registerRowId:'',registerStatus:targetRegisterRule(category)?.defaultStatus??''}));
}}>{targetCategories.map(category=><option key={category}>{category}</option>)}</select></div>}
 <p className="stock-note">{selection?weeklyTargetCategory(selection.category)+' · ':''}{draft.week&&weekLabel(draft.week)}</p><div className="stock-form-grid">{employeeField('manager','Assignee name')}{employeeField('assigneeEmail','Assign to (email)')}<label>Trade<select disabled={mode==='edit'} value={draft.trade} onChange={e=>setDraft((previous:any)=>({...previous,trade:e.target.value,registerRowId:''}))}>{p.trades.map(t=><option key={t}>{t}</option>)}</select></label><label>Location<input maxLength={250} value={draft.location} onChange={e=>field('location',e.target.value)}/></label><label>Target quantity<input required type="number" min="0.001" step="any" value={draft.target} onChange={e=>field('target',e.target.value)}/></label><label>Unit<input required maxLength={30} value={draft.unit} onChange={e=>field('unit',e.target.value)}/></label>{mode==='create'&&<label>Start date<input required type="date" min={draft.week} max={draft.due} value={draft.start} onChange={e=>field('start',e.target.value)}/></label>}<label>Due date<input required type="date" min={draft.start} max={mode==='create'&&draft.week?shiftDay(draft.week,6):undefined} value={draft.due} onChange={e=>field('due',e.target.value)}/></label></div>
 {mode==='create'&&creationRule&&<div className="stock-form-grid">
   <label>Link {creationRule.label} row on completion<select value={draft.registerRowId} onChange={e=>chooseRegisterRow(e.target.value)}>
     <option value="">No linked row</option>
     {registerOptions.map(row=>{
       const reference=creationRule.section==='design'?row.drawingNo:creationRule.section==='tds'?row.tdsNo:row.po||row.loi||row.boq;
       return <option key={row.id} value={row.id}>{row.name}{reference?` · ${reference}`:''} · {row[creationRule.field]||'Not recorded'}</option>;
     })}
   </select></label>
   {draft.registerRowId&&<label>Status when completed<select required value={draft.registerStatus} onChange={e=>field('registerStatus',e.target.value)}>
     <option value="">Choose a status</option>
     {creationRule.statuses.map(status=><option key={status}>{status}</option>)}
   </select></label>}
 </div>}</>:<>
 {selection&&<p className="stock-note">{selection.name} · {selection.manager} · Due {selection.due}</p>}
 {mode==='progress'&&<><label>Total completed quantity<input required type="number" min="0" max={selection?.target} step="any" value={draft.done} onChange={e=>field('done',e.target.value)}/></label><label>Status<select value={draft.status} onChange={e=>field('status',e.target.value)}>{['Not started','In progress','Blocked','Submitted for review'].map(s=><option key={s}>{s}</option>)}</select></label><p className="stock-note">Enter total work completed. To submit completion, meet the target and attach proof. Planning then approves closure.</p></>}
 {mode==='review'&&<label>Decision<select value={draft.decision} onChange={e=>field('decision',e.target.value)}>{['Approve completion','Request changes','Approve revised date','Reject revised date'].map(s=><option key={s}>{s}</option>)}</select></label>}
 <label>{mode==='delay'?'Delay reason / issue':'Update / review comments'}<textarea required maxLength={2000} value={draft.note} onChange={e=>field('note',e.target.value)}/></label>
 {mode==='delay'&&<><label>Help required<textarea required maxLength={2000} value={draft.help} onChange={e=>field('help',e.target.value)} placeholder="What is needed to resolve this issue? Enter None if no help is needed."/></label><label>Proposed completion date<input required type="date" min={today} value={draft.proposed} onChange={e=>field('proposed',e.target.value)}/></label><p className="stock-note">Proof is required. The deadline changes only after planning approves the proposed date.</p></>}
 <label>Attach photos or documents<input type="file" multiple accept="image/png,image/jpeg,image/webp,application/pdf" onChange={e=>{void files(e.target.files);e.target.value='';}}/></label><p className="stock-note">JPG, PNG, WebP or PDF · 512 KB per file · 2 MB of attachments per task. Use a document link for larger files. Up to 3 pieces of proof per update.</p><div className="monthly-link"><input type="url" aria-label="Evidence document link" placeholder="https://… evidence link" value={link} onChange={e=>setLink(e.target.value)}/><button type="button" className="btn" onClick={addLink}>Add link</button></div><div className="monthly-proof">{proof.map((f,i)=><span key={i}>{f.name}<button type="button" aria-label={`Remove ${f.name}`} onClick={()=>setProof(x=>x.filter((_,n)=>n!==i))}>×</button></span>)}</div>
 </>}
 <div className="stock-editor-buttons"><button type="button" className="btn" onClick={()=>setMode('')}>Cancel</button><button className="btn primary" type="submit">{busy?'Saving…':reading?'Reading proof…':'Save'}</button></div></fieldset></form>}
 {mode&&error&&<p className="form-error" role="alert">{error}</p>}</dialog></div>;
}

export default function Page() {
  return <ProjectControl view="monthly" ProjectPage={WeeklyTargetsPage}/>;
}

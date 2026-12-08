import {changeMonthly,validateMonthly} from './weekly-targets';
import {procurementStageAtLeast,targetRegisterRows,targetRegisterRule,type MonthlyTask} from '../monthly';
import {equalValue} from '../register-schema';
import {updateProductivity,validateProductivity} from './productivity';
import {collectLegacyProductivity} from './productivity-migration.mjs';
import type {ProductivityRecord} from '../productivity';
import {isDeepStrictEqual} from 'node:util';
import {randomUUID} from 'node:crypto';
import {blankProject,initialWorkspace,inRegister,type Workspace,type Project,type Row} from '../project';
import {ensurePortfolio} from './portfolio-seed';
import {applyRegisterUpdates} from '../register-updates';
import {applyRowEdit,RowEditError} from '../row-edits';

import {registerDateTargets, registerTargetId, validRegisterDate} from '../register-date-targets';
import {isSitePin, siteLocationFields} from '../site-locations';

export const registers=['items','design','fronts','milestones','expenses','bills','recurring','history','stock','monthly','wms'] as const;
export type SavedWorkspace={workspace:Workspace;version:number;initialized:boolean;storage:'sqlite'|'supabase'};
const object=(value:unknown):value is Record<string,any>=>!!value&&typeof value==='object'&&!Array.isArray(value);
const idValid=(value:unknown)=>typeof value==='string'&&value.length>0&&value.length<=191;

export function validateWorkspace(value:unknown):asserts value is Workspace {
  if(!object(value)||!Array.isArray(value.projects)||value.projects.length>500)throw new RowEditError('Invalid project data.');
  const projectIds=new Set<string>();
  for(const project of value.projects){
    if(!object(project)||!idValid(project.id)||projectIds.has(project.id))throw new RowEditError('Project IDs must be present and unique.');
    projectIds.add(project.id);
    if(typeof project.name!=='string'||!project.name.trim()||project.name.length>250||typeof project.code!=='string'||!project.code.trim()||project.code.length>100)throw new RowEditError('Enter a valid project name and code.');
    if(!Array.isArray(project.trades)||project.trades.some((t:unknown)=>typeof t!=='string'))throw new RowEditError('Invalid project trades.');
    if(project.dismissedRegisterTargets!==undefined&&(!object(project.dismissedRegisterTargets)||
      Object.entries(project.dismissedRegisterTargets).some(([key,date])=>!registerTargetId(key)||!validRegisterDate(date)))) {
      throw new RowEditError('Invalid dismissed register targets.');
    }
    if(project.siteLocations!==undefined&&(!object(project.siteLocations)||
      Object.entries(project.siteLocations).some(([key,pin])=>!Object.hasOwn(siteLocationFields,key)||!isSitePin(pin)))) {
      throw new RowEditError('Invalid site map coordinates.');
    }
    if(project.stock===undefined)project.stock=[];
    if(project.monthly===undefined)project.monthly=[];
    if(project.wms===undefined)project.wms=[];
    for(const key of registers){
      if(!Array.isArray(project[key])||project[key].length>10000)throw new RowEditError(`Invalid ${key} records.`);
      const ids=new Set<string>();
      for(const record of project[key]){
        if(!object(record)||!(idValid(record.id)||key==='monthly'&&typeof record.id==='string'&&registerTargetId(record.id))||ids.has(record.id))throw new RowEditError(`Each ${key} record must have a unique ID.`);
        if(key==='stock'&&(!Number.isFinite(record.qty)||record.qty<0||!Number.isFinite(record.minimum)||record.minimum<0||typeof record.name!=='string'||!record.name.trim()||typeof record.unit!=='string'||!record.unit.trim()||!project.trades.includes(record.trade)))throw new RowEditError('Invalid site stock entry.');
        if(key==='monthly')validateMonthly(record);
        ids.add(record.id);
      }
    }
  }
  if(value.productivity!==undefined){
    if(!Array.isArray(value.productivity)||value.productivity.some(record=>!object(record)||!idValid(record.id))||new Set(value.productivity.map(record=>record.id)).size!==value.productivity.length)throw new RowEditError('Invalid productivity records.');
    validateProductivity(value.productivity);
  }
}

export function mutateWorkspace(saved:SavedWorkspace,method:string,input:any):Workspace {
  if(!object(input))throw new RowEditError('Invalid request.');
  const {workspace}=saved;
  if(method==='DELETE'&&input.section==='productivity'&&input.kind==='person'){
    if(!idValid(input.id))throw new RowEditError('Choose a person to delete.');
    const records=workspace.productivity??[];
    if(!records.some(record=>record.kind==='person'&&record.id===input.id))throw new RowEditError('This person no longer exists.',404);
    const entryCount=records.filter(record=>record.kind==='entry'&&record.personId===input.id).length;
    if(entryCount!==input.entryCount)throw new RowEditError('The number of work entries changed. Cancel and review the latest history before deleting.',409);
    const productivity=records.filter(record=>record.kind==='person'?record.id!==input.id:record.personId!==input.id);
    return {...workspace,productivity};
  }
  if(method==='PATCH'&&input.section==='productivity'){
    if(!idValid(input.id)||!object(input.values))throw new RowEditError('Choose a valid productivity entry.');
    const productivity=updateProductivity(workspace.productivity??[],input.id,input.values,input.expected,workspace.projects);
    return {...workspace,productivity};
  }
  if(method==='PATCH'&&input.section==='monthly'){
    const project=workspace.projects.find(p=>p.id===input.projectId);
    if(!project)throw new RowEditError('Project not found.',404);
    const isRegisterTarget=typeof input.id==='string'&&registerTargetId(input.id);
    if(!idValid(input.id)&&!isRegisterTarget)throw new RowEditError('Invalid work item ID.');
    if(isRegisterTarget&&input.action==='create')throw new RowEditError('Open the register target to assign it.');
    const existing=project.monthly.find(r=>r.id===input.id);
    const automatic=isRegisterTarget&&!existing?registerDateTargets(project).find(task=>task.id===input.id):undefined;
    if(automatic&&!['complete','edit'].includes(input.action))throw new RowEditError('Assign this target first.');
    const record=changeMonthly((existing as MonthlyTask|undefined)??automatic,input,project);
    let savedWorkspace=workspace;
    let syncNote='';
    if(record.status==='Completed'&&record.registerLink){
      const rule=targetRegisterRule(record.category);
      if(!rule)throw new RowEditError('This target has an invalid register link.');
      const {rowId,status}=record.registerLink;
      const row=targetRegisterRows(project,rule.section,record.trade).find(row=>row.id===rowId);
      if(!row)throw new RowEditError('The linked register row has been removed or changed trade. The target is still open.',409);
      const current=row[rule.field];
      const alreadyReached=current===status||rule.section==='procurement'&&procurementStageAtLeast(current,status);
      if(alreadyReached){
        syncNote=`${rule.label} already at ${current}.`;
      }else {
        if(!Object.hasOwn(input,'expectedRegisterStatus')||!equalValue(current,input.expectedRegisterStatus))
          throw new RowEditError('The linked register status changed. Review the latest status before completing this target.',409);
        savedWorkspace=applyRowEdit(workspace,{projectId:project.id,section:rule.section,id:rowId,
          values:{[rule.field]:status},expected:{[rule.field]:current??null}},record.updatedAt,randomUUID());
        syncNote=`${rule.label} updated to ${status}.`;
      }
      const event=record.events.at(-1);
      if(event)event.note+=` ${syncNote}`;
    }
    const savedProject=savedWorkspace.projects.find(p=>p.id===project.id)!;
    const next={...savedProject,monthly:existing?savedProject.monthly.map(r=>r.id===record.id?record:r):[...savedProject.monthly,record],history:[{id:randomUUID(),name:`Weekly target · ${record.name}: ${record.events.at(-1)?.kind}${syncNote?' · '+syncNote:''}`,date:record.updatedAt},...savedProject.history].slice(0,1000)};
    return {...savedWorkspace,projects:savedWorkspace.projects.map(p=>p.id===project.id?next:p)};
  }
  if(method==='PATCH'&&input.section==='stock'){
    const project=workspace.projects.find(p=>p.id===input.projectId);
    if(!project)throw new RowEditError('Project not found.',404);
    if(!idValid(input.id)||!object(input.values))throw new RowEditError('Invalid stock entry.');
    const existing=project.stock.find(r=>r.id===input.id);
    if(input.isNew?!!existing:!existing)throw new RowEditError('Stock records changed. Reload before saving.',409);
    if(existing&&!isDeepStrictEqual(existing,input.expected))throw new RowEditError('This stock entry changed. Close and reopen it before saving.',409);
    const v=input.values;
    if(typeof v.name!=='string'||!v.name.trim()||v.name.length>250||typeof v.unit!=='string'||!v.unit.trim()||v.unit.length>30)throw new RowEditError('Enter a material name and unit.');
    if(!project.trades.includes(v.trade))throw new RowEditError('Select a project trade.');
    if(!Number.isFinite(v.qty)||v.qty<0||!Number.isFinite(v.minimum)||v.minimum<0)throw new RowEditError('Stock quantities must be zero or greater.');
    if(typeof v.location!=='string'||v.location.length>250||typeof v.notes!=='string'||v.notes.length>2000)throw new RowEditError('Location or notes are invalid.');
    const record={id:input.id,name:v.name.trim(),trade:v.trade,unit:v.unit.trim(),qty:v.qty,minimum:v.minimum,location:v.location.trim(),notes:v.notes.trim(),updatedAt:new Date().toISOString()};
    if(project.stock.some(r=>r.id!==record.id&&['name','trade','unit','location'].every(k=>String(r[k]).toLowerCase()===String((record as any)[k]).toLowerCase())))throw new RowEditError('This material and location already exist. Update the existing stock entry.');
    const next={...project,stock:existing?project.stock.map(r=>r.id===record.id?record:r):[...project.stock,record],history:[{id:randomUUID(),name:`Site stock · ${record.name}: ${existing?.qty??0} → ${record.qty} ${record.unit}`,date:record.updatedAt},...project.history].slice(0,1000)};
    return {projects:workspace.projects.map(p=>p.id===project.id?next:p)};
  }
  if(method==='PATCH'){
    if(!['tds','procurement','design'].includes(input.section)||!idValid(input.id)||!object(input.values)||!object(input.expected))throw new RowEditError('Invalid record edit.');
    return applyRowEdit(workspace,input as any,new Date().toISOString(),randomUUID());
  }
  if(method==='POST'){
    const name=String(input.name||'').trim(),code=String(input.code||'').trim();
    if(!name||!code||name.length>250||code.length>100)throw new RowEditError('Enter a project name and code.');
    if(workspace.projects.some(p=>p.code.toLowerCase()===code.toLowerCase()))throw new RowEditError('This project code already exists.');
    if([input.contract,input.gst,input.margin].some((value,index)=>value!==undefined&&(!Number.isFinite(value)||value<0||(index>0&&value>100))))throw new RowEditError('Check the contract, GST, and margin.');
    const project={...blankProject(name,'Other'),code,contract:input.contract??0,gst:input.gst??0,margin:input.margin??15,location:String(input.location||'').trim(),start:'',end:'',budget:null,retention:null,paymentDays:null,advance:null,notes:'',history:[{id:randomUUID(),name:'Project created',date:new Date().toISOString()}]};
    return {projects:[...workspace.projects,project]};
  }
  if(method==='DELETE'){
    const project=workspace.projects.find(p=>p.id===input.projectId);
    if(!project)throw new RowEditError('Project no longer exists.',404);
    if(input.kind==='project'){
      if(input.version!==saved.version)throw new RowEditError('Records changed. Review the latest project before deleting.',409);
      return {projects:workspace.projects.filter(p=>p.id!==input.projectId)};
    }
    if(input.kind==='tracker'){
      const section=input.section;
      if(section!=='tds'&&section!=='procurement')throw new RowEditError('Choose a TDS or Procurement table.');
      const other=section==='tds'?'procurement':'tds';
      const count=project.items.filter(row=>inRegister(row,section)).length;
      if(input.version!==saved.version||input.count!==count)throw new RowEditError('Records changed. Review the latest table before deleting.',409);
      if(!count)throw new RowEditError('This table is already empty.',409);
      const items=project.items.flatMap(row=>{
        if(!inRegister(row,section))return [row];
        return inRegister(row,other)?[{...row,registerSections:[other]}]:[];
      });
      const name=section==='tds'?'TDS':'Procurement';
      const history=[{id:randomUUID(),name:`Cleared ${name} table · ${count} rows`,date:new Date().toISOString()},...project.history].slice(0,1000);
      return {...workspace,projects:workspace.projects.map(p=>p.id===project.id?{...p,items,history}:p)};
    }
    if(input.section==='monthly'){
      const saved=project.monthly.find(task=>task.id===input.id) as MonthlyTask|undefined;
      const task=saved??registerDateTargets(project).find(target=>target.id===input.id);
      if(!task)throw new RowEditError('This target no longer exists.',404);
      if(!isDeepStrictEqual(task,input.expected))throw new RowEditError('This target changed. Reopen it before deleting.',409);
      const next={...project,monthly:project.monthly.filter(row=>row.id!==task.id),
        history:[{id:randomUUID(),name:`Deleted weekly target · ${task.name}`,date:new Date().toISOString()},...project.history].slice(0,1000)};
      if(task.automatic&&registerTargetId(task.id)){
        next.dismissedRegisterTargets={...project.dismissedRegisterTargets,[task.id]:task.originalDue};
      }
      return {...workspace,projects:workspace.projects.map(row=>row.id===project.id?next:row)};
    }
    if(!['tds','procurement','design','stock'].includes(input.section))throw new RowEditError('Invalid register.');
    const key=input.section==='stock'?'stock':input.section==='design'?'design':'items',row=project[key].find(r=>r.id===input.id);
    if(!row)throw new RowEditError('Row no longer exists.',404);
    if(!isDeepStrictEqual(row,input.expected))throw new RowEditError('This row changed. Reload it before deleting.',409);
    const next={...project,[key]:project[key].filter(r=>r.id!==input.id),history:[{id:randomUUID(),name:`Deleted ${row.name}`,date:new Date().toISOString()},...project.history].slice(0,1000)};
    return {projects:workspace.projects.map(p=>p.id===project.id?next:p)};
  }
  if(method==='PUT'){
    if(input.version!==saved.version)throw new RowEditError('The project records changed. Reload before saving.',409);
    if(Array.isArray(input.workspace?.projects))for(const p of input.workspace.projects){
      const old=workspace.projects.find(project=>project.id===p.id);
      p.stock??=old?.stock??[];
      p.wms??=old?.wms??[];
    }
    if(Array.isArray(input.workspace?.projects))for(const p of input.workspace.projects){
      const old=workspace.projects.find(x=>x.id===p.id)?.monthly||[];
      if(p.monthly!==undefined&&!isDeepStrictEqual(p.monthly,old))throw new RowEditError('Update monthly work through its register to preserve deadlines and history.');
      p.monthly=old;
    }
    validateWorkspace(input.workspace);
    return {projects:input.workspace.projects};
  }
  throw new RowEditError('Unsupported operation.',405);
}

export function updateWorkspace(saved:SavedWorkspace,method:string,input:unknown):Workspace {
  let next:Workspace;
  if(method==='POST'&&object(input)&&input.action==='initialize'){
    if(saved.initialized)throw new RowEditError('Projects are already set up. Reload the page to view them.',409);
    if(input.source==='browser'){validateWorkspace(input.workspace);next=applyRegisterUpdates(input.workspace);}
    else if(input.source==='included')next=applyRegisterUpdates(ensurePortfolio(initialWorkspace()));
    else throw new RowEditError('Choose which records to import.');
  }else{
    if(!saved.initialized)throw new RowEditError('Choose your starting records before editing.',409);
    next=mutateWorkspace(saved,method,input);
  }
  if(method==='POST'&&object(input)&&input.action==='initialize'&&input.source==='browser'){
    next.productivity??=collectLegacyProductivity(next.projects);
    for(const project of next.projects)delete (project as Project&{productivity?:unknown}).productivity;
  }
  const productivity=next.productivity??saved.workspace.productivity??[];
  next={...next,productivity};
  validateWorkspace(next);
  return next;
}

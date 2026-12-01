import {randomUUID as importId,createHash} from "node:crypto";
import type {TdsImportEntry} from "../../frontend/lib/server-tds-import";
import {changeMonthly,validateMonthly} from './monthly';
import {updateProductivity,validateProductivity} from './productivity';
import {collectLegacyProductivity,legacyProductivityPersonId} from './productivity-migration.mjs';
import type {ProductivityRecord} from '../../frontend/lib/productivity';
import mysql, {type Pool, type PoolConnection, type RowDataPacket} from 'mysql2/promise';
import {isDeepStrictEqual} from 'node:util';
import {randomUUID} from 'node:crypto';
import {readConfig} from './config.mjs';
import {blankProject,initialWorkspace,inRegister,type Workspace,type Project,type Row} from '../../frontend/lib/project';
import {ensurePortfolio} from './portfolio-seed';
import {applyBatches,applyRegisterUpdates} from '../../frontend/lib/register-updates';
import {applyRowEdit,RowEditError} from '../../frontend/lib/row-edits';

export const registers=['items','design','fronts','milestones','expenses','bills','recurring','history','stock','monthly'] as const;
export type SavedWorkspace={workspace:Workspace;version:number;initialized:boolean;storage:'mysql'};
const globalPool=globalThis as typeof globalThis & {dashMysqlPool?:Pool};
function pool(){return globalPool.dashMysqlPool??=mysql.createPool({...readConfig(),connectionLimit:5,waitForConnections:true,queueLimit:30});}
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
    if(project.stock===undefined)project.stock=[];
    if(project.monthly===undefined)project.monthly=[];
    for(const key of registers){
      if(!Array.isArray(project[key])||project[key].length>10000)throw new RowEditError(`Invalid ${key} records.`);
      const ids=new Set<string>();
      for(const record of project[key]){
        if(!object(record)||!idValid(record.id)||ids.has(record.id))throw new RowEditError(`Each ${key} record must have a unique ID.`);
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
    if(!idValid(input.id))throw new RowEditError('Invalid work item ID.');
    const existing=project.monthly.find(r=>r.id===input.id);
    const record=changeMonthly(existing as any,input,project.trades);
    const next={...project,monthly:existing?project.monthly.map(r=>r.id===record.id?record:r):[...project.monthly,record],history:[{id:randomUUID(),name:`Monthly work · ${record.name}: ${record.events.at(-1)?.kind}`,date:record.updatedAt},...project.history].slice(0,1000)};
    return {projects:workspace.projects.map(p=>p.id===project.id?next:p)};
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
    const project={...blankProject(name,'Other'),code,location:String(input.location||'').trim(),start:'',end:'',budget:null,retention:null,paymentDays:null,advance:null,notes:'',history:[{id:randomUUID(),name:'Project created',date:new Date().toISOString()}]};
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
    if(!['tds','procurement','design','stock','monthly'].includes(input.section))throw new RowEditError('Invalid register.');
    const key=input.section==='monthly'?'monthly':input.section==='stock'?'stock':input.section==='design'?'design':'items',row=project[key].find(r=>r.id===input.id);
    if(!row)throw new RowEditError('Row no longer exists.',404);
    if(!isDeepStrictEqual(row,input.expected))throw new RowEditError('This row changed. Reload it before deleting.',409);
    const next={...project,[key]:project[key].filter(r=>r.id!==input.id),history:[{id:randomUUID(),name:`Deleted ${row.name}`,date:new Date().toISOString()},...project.history].slice(0,1000)};
    return {projects:workspace.projects.map(p=>p.id===project.id?next:p)};
  }
  if(method==='PUT'){
    if(input.version!==saved.version)throw new RowEditError('The project records changed. Reload before saving.',409);
    if(Array.isArray(input.workspace?.projects))for(const p of input.workspace.projects)if(p.stock===undefined)p.stock=workspace.projects.find(old=>old.id===p.id)?.stock||[];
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

const decode=(data:any)=>typeof data==='string'?JSON.parse(data):data;
async function read(connection:PoolConnection):Promise<SavedWorkspace>{
  const [state]=await connection.query<RowDataPacket[]>('SELECT version, initialized FROM dash_workspace WHERE id=1 FOR UPDATE');
  if(!state.length)throw new Error('MYSQL_NOT_CONFIGURED');
  const [projects]=await connection.query<RowDataPacket[]>('SELECT id,details FROM dash_projects ORDER BY position');
  const [records]=await connection.query<RowDataPacket[]>("SELECT project_id,register_name,record_data FROM dash_records WHERE register_name <> 'tds-import' ORDER BY project_id,register_name,position");
  const result=projects.map(row=>({...decode(row.details),...Object.fromEntries(registers.map(key=>[key,[]]))})) as Project[];
  const byId=new Map(result.map(p=>[p.id,p]));
  for(const row of records){
    if(row.register_name==='productivity')continue;
    const p=byId.get(row.project_id),kind=row.register_name as typeof registers[number];
    if(!p||!registers.includes(kind))throw new Error('INVALID_DATABASE_RECORD');
    p[kind].push(decode(row.record_data));
  }
  const [productivityRows]=await connection.query<RowDataPacket[]>('SELECT record_data FROM dash_productivity ORDER BY id');
  const productivity:ProductivityRecord[]=productivityRows.map(row=>decode(row.record_data));
  return {workspace:{projects:result,productivity},version:Number(state[0].version),initialized:!!state[0].initialized,storage:'mysql'};
}

async function persist(connection:PoolConnection,before:Workspace,after:Workspace){
  // Update only changed projects. All writes and the version increment share one transaction.
  const nextIds=new Set(after.projects.map(p=>p.id));
  for(const p of before.projects)if(!nextIds.has(p.id))await connection.execute('DELETE FROM dash_projects WHERE id=?',[p.id]);
  for(const [position,p] of after.projects.entries()){
    const previous=before.projects.find(x=>x.id===p.id);
    if(isDeepStrictEqual(previous,p)&&before.projects[position]?.id===p.id)continue;
    const details={...p} as Record<string,any>;
    for(const key of registers)delete details[key];
    await connection.execute('INSERT INTO dash_projects (id,position,name,code,details) VALUES (?,?,?,?,?) ON DUPLICATE KEY UPDATE position=VALUES(position),name=VALUES(name),code=VALUES(code),details=VALUES(details)',[p.id,position,p.name,p.code,JSON.stringify(details)]);
    for(const kind of registers){
      if(isDeepStrictEqual(previous?.[kind],p[kind]))continue;
      await connection.execute('DELETE FROM dash_records WHERE project_id=? AND register_name=?',[p.id,kind]);
      const rows=p[kind];
      const batchSize=kind==='monthly'?1:100;
      for(let offset=0;offset<rows.length;offset+=batchSize){
        const chunk=rows.slice(offset,offset+batchSize);
        const placeholders=chunk.map(()=>'(?,?,?,?,?)').join(',');
        await connection.execute(`INSERT INTO dash_records (project_id,register_name,id,position,record_data) VALUES ${placeholders}`,chunk.flatMap((row,index)=>[p.id,kind,row.id,offset+index,JSON.stringify(row)]));
      }
    }
  }
}

async function removeLegacyProductivity(connection:PoolConnection,personIds:Set<string>){
  if(!personIds.size)return;
  const [rows]=await connection.query<RowDataPacket[]>("SELECT project_id,id,record_data FROM dash_records WHERE register_name='productivity'");
  const decoded=rows.map(row=>({ projectId:row.project_id,id:row.id,record:decode(row.record_data) as ProductivityRecord }));
  const legacyKeys=new Set(decoded.filter(({record})=>record.kind==='person'&&personIds.has(legacyProductivityPersonId(record))).map(row=>JSON.stringify([row.projectId,row.id])));
  for(const {projectId,id,record} of decoded){
    const ownerId=record.kind==='entry'?record.personId:id;
    if(legacyKeys.has(JSON.stringify([projectId,ownerId])))await connection.execute("DELETE FROM dash_records WHERE project_id=? AND register_name='productivity' AND id=?",[projectId,id]);
  }
}

export async function workspaceOperation(method:string,input?:unknown):Promise<SavedWorkspace>{
  const connection=await pool().getConnection();
  try{
    await connection.beginTransaction();
    const saved=await read(connection);
    if(method==='GET'){await connection.commit();return saved;}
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
    await persist(connection,saved.workspace,next);
    const previousProductivity=new Map(saved.workspace.productivity?.map(record=>[record.id,record]));
    const currentProductivityIds=new Set(productivity.map(record=>record.id));
    const removedPeople=new Set<string>();
    for(const record of previousProductivity.values()){
      if(currentProductivityIds.has(record.id))continue;
      await connection.execute('DELETE FROM dash_productivity WHERE id=?',[record.id]);
      if(record.kind==='person'&&record.id.startsWith('legacy-'))removedPeople.add(record.id);
    }
    // Remove the corresponding old copies so a future migration cannot restore deleted work.
    await removeLegacyProductivity(connection,removedPeople);
    for(const record of productivity){
      if(isDeepStrictEqual(previousProductivity.get(record.id),record))continue;
      await connection.execute('INSERT INTO dash_productivity (id,record_data) VALUES (?,?) ON DUPLICATE KEY UPDATE record_data=VALUES(record_data)',[record.id,JSON.stringify(record)]);
    }
    const version=saved.version+1;
    await connection.execute('UPDATE dash_workspace SET version=?,initialized=TRUE WHERE id=1',[version]);
    await connection.commit();
    return {workspace:next,version,initialized:true,storage:'mysql'};
  }catch(error){await connection.rollback();throw error;}finally{connection.release();}
}

export function databaseError(error:unknown){
  if(error instanceof RowEditError)return {status:error.status,error:error.message};
  if(error instanceof SyntaxError)return {status:400,error:'The request contains invalid JSON.'};
  const failure=error as {code?:string;message?:string}|null;
  const reason=failure?.message==='MYSQL_NOT_CONFIGURED'?'MYSQL_NOT_CONFIGURED':failure?.code;
  console.error('Workspace database request failed',reason??'Unknown error');
  return {status:503,error:'Project records are temporarily unavailable. Please try again.'};
}

type ImportRequest={projectId:string;filename:string;bytes:Buffer;email:string;apply?:{version:number;digest:string;selection:string}};

export async function importTdsWorkbook(input:ImportRequest){
  const {maxUploadBytes}=await import("../../frontend/lib/server-tds-import");
  const {readProjectWorkbook,previewProjectWorkbook}=await import("../../frontend/lib/server-project-import");
  if(input.bytes.length<1||input.bytes.length>maxUploadBytes)throw new RowEditError("Choose an Excel file up to 5 MB.",413);
  const digest=createHash("sha256").update(input.bytes).digest("hex");
  if(input.apply&&input.apply.digest!==digest)throw new RowEditError("The file changed. Preview it again.",409);
  const sheets=await readProjectWorkbook(input.bytes);
  const connection=await pool().getConnection();
  try{
    await connection.beginTransaction();
    const saved=await read(connection);
    const project=saved.workspace.projects.find(item=>item.id===input.projectId);
    if(!project||!saved.initialized)throw new RowEditError("Project not found.",404);
    if(input.apply&&input.apply.version!==saved.version)throw new RowEditError("The workspace changed after your preview. Run the preview again.",409);
    const {preview,layouts,linkProcurement}=previewProjectWorkbook(project,sheets);
    if(!input.apply){
      await connection.commit();
      return {...preview,digest,version:saved.version};
    }
    if(input.apply.selection.length!==preview.rows.length)throw new RowEditError("The selection changed. Run the preview again.",409);
    const selected=preview.rows.filter((_,index)=>input.apply?.selection[index]==="1");
    if(!selected.length)throw new RowEditError("Select at least one row to apply.");
    const selectedMaterials=new Set(selected.filter(row=>row.isNew&&row.tracker!=="design").map(row=>row.id));
    const selectedDrawings=selected.filter(row=>row.isNew&&row.tracker==="design");
    if(project.items.length+selectedMaterials.size>10000||project.design.length+selectedDrawings.length>10000)
      throw new RowEditError("The project would exceed its register limit.");
    const entry:TdsImportEntry={
      id:importId(),filename:input.filename,email:input.email,importedAt:new Date().toISOString(),
      updated:selected.filter(row=>!row.isNew).length,added:selected.filter(row=>row.isNew).length,issues:preview.issues.length,
    };
    const sourceDate=project.sources?.tds?.asOf||project.asOf;
    const batches:Parameters<typeof applyBatches>[1]=[];
    const materialIds=new Set(project.items.map(row=>row.id));
    for(const {section,sheet} of preview.trackers){
      const group=selected.filter(row=>row.tracker===section&&row.sheet===sheet);
      if(!group.length)continue;
      const batch=(register:typeof section,includeEmbedded=false)=>{
        const rows=group.flatMap(row=>{
          const edits=row.changes.filter(change=>change.section!=="workbook"&&(change.section??section)===register);
          if(includeEmbedded&&!edits.length)return [];
          const previous=(register==="design"?project.design:project.items).find(item=>item.id===row.id);
          const isNew=!includeEmbedded&&row.isNew&&(register==="design"||!materialIds.has(row.id));
          if(register!=="design")materialIds.add(row.id);
          const values=Object.fromEntries(edits.filter(change=>isNew||!row.isNew||change.key!=="name"&&change.key!=="trade").map(change=>[change.key,change.after]));
          return [{
            id:row.id,isNew,values,
            reviewedManual:Object.fromEntries(edits.filter(change=>change.manual).map(change=>[change.key,previous?.manualFields?.[change.key]])),
          }];
        });
        if(rows.length)batches.push({
          id:entry.id+"-"+batches.length,section:register,file:entry.filename,sheet,
          asOf:project.sources?.[register]?.asOf||sourceDate,importedAt:entry.importedAt,rows,
        });
      };
      batch(section);
      if(section==="tds"&&linkProcurement)batch("procurement",true);
    }
    const next=applyBatches(project,batches);
    if(layouts.tds?.columns.length&&selected.some(row=>row.tracker==="tds"))next.trackerWorkbook=layouts.tds;
    const selectedProcurement=selected.find(row=>row.tracker==="procurement");
    if(selectedProcurement?.sheet){
      const layout=layouts.procurement.get(selectedProcurement.sheet);
      if(layout?.columns.length)next.procurementWorkbook=layout;
    }
    const materials=new Map(next.items.map(row=>[row.id,row]));
    const original=new Map(project.items.map(row=>[row.id,row]));
    for(const imported of selected){
      if(imported.tracker==="design")continue;
      const row=materials.get(imported.id)!;
      const previous=original.get(row.id);
      if(imported.isNew&&!row.registerSections)row.registerSections=[];
      const sections=new Set<string>(row.registerSections??["tds","procurement"]);
      sections.add(imported.tracker!);
      if(imported.tracker==="tds"&&linkProcurement)sections.add("procurement");
      if(!previous||row.registerSections)row.registerSections=[...sections];
      if(imported.isNew&&sections.has("procurement")&&row.stage==="Not recorded")row.stage="Not started";
      const custom=imported.changes.filter(change=>change.section==="workbook");
      if(!custom.length)continue;
      row.workbookCells={...row.workbookCells,...Object.fromEntries(custom.map(change=>[change.key,change.after]))};
      row.changeHistory=[...(row.changeHistory??[]),{
        id:entry.id+":"+imported.tracker+":"+row.id,date:entry.importedAt,section:imported.tracker,source:entry.filename,
        action:"Workbook fields updated",changes:custom.map(change=>({field:change.label,before:change.before,after:change.after})),
      }];
    }
    const workspace={...saved.workspace,projects:saved.workspace.projects.map(item=>item.id===project.id?next:item)};
    validateWorkspace(workspace);
    await persist(connection,saved.workspace,workspace);
    await connection.execute(
      "INSERT INTO dash_records (project_id,register_name,id,position,record_data) VALUES (?,'tds-import',?,0,?)",
      [project.id,entry.id,JSON.stringify({entry,base64:input.bytes.toString("base64")})],
    );
    const version=saved.version+1;
    await connection.execute("UPDATE dash_workspace SET version=? WHERE id=1",[version]);
    await connection.commit();
    return {entry,saved:{...saved,workspace,version}};
  }catch(error){await connection.rollback();throw error;}finally{connection.release();}
}

export async function tdsImportHistory(projectId:string){
  const [rows]=await pool().execute<RowDataPacket[]>(
    "SELECT JSON_EXTRACT(record_data,'$.entry') AS entry FROM dash_records WHERE project_id=? AND register_name='tds-import' ORDER BY JSON_UNQUOTE(JSON_EXTRACT(record_data,'$.entry.importedAt')) DESC,id DESC",
    [projectId],
  );
  return rows.map(row=>decode(row.entry) as TdsImportEntry);
}

export async function tdsImportFile(projectId:string,id:string){
  const [rows]=await pool().execute<RowDataPacket[]>(
    "SELECT record_data FROM dash_records WHERE project_id=? AND register_name='tds-import' AND id=?",[projectId,id],
  );
  if(!rows.length)throw new RowEditError("Workbook not found.",404);
  const archive=decode(rows[0].record_data) as {entry:TdsImportEntry;base64:string};
  return {filename:archive.entry.filename,bytes:Buffer.from(archive.base64,"base64")};
}
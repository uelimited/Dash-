import {randomUUID} from 'node:crypto';
import type {PoolConnection, RowDataPacket, ResultSetHeader} from 'mysql2/promise';
import {trackerPool} from '../db';
import {syncMaterial,deleteMaterial,type Material} from '../material-sync';
import {idValid,transaction,ensureProject as ensureTrackerProject,databaseError} from '../common';
import {validateItemInput,TdsValidationError,type TdsItem,type TdsItemInput,type TdsPayload,type TdsProject} from '../../../frontend/trackers/tds/schema';

// proposed_makes is a JSON array; older plain-text values are read as a single make.
function readMakes(value:string):string[]{
  if(!value)return [];
  try{const list=JSON.parse(value);if(Array.isArray(list))return list.map(String);}catch{}
  return [value];
}

function toItem(row:RowDataPacket,revisions:RowDataPacket[]):TdsItem{
  return {
    id:row.id,projectId:row.project_id,position:row.position,sNo:row.s_no,service:row.service,documentNo:row.document_no,
    description:row.description,quantity:row.quantity,unit:row.unit,tenderMakes:row.tender_makes,proposedMakes:readMakes(row.proposed_makes),
    installationPriority:row.installation_priority,priority:row.priority,
    leadTimeDays:row.lead_time_days,remarks:row.remarks,version:row.version,
    revisions:revisions.map(r=>({revision:r.revision,targetDate:r.target_date,submissionDate:r.submission_date,status:r.status,replyDate:r.reply_date,comment:r.comment})),
  };
}

const itemColumns=(i:TdsItemInput)=>[i.sNo,i.service,i.documentNo,i.description,i.quantity,i.unit,i.tenderMakes,JSON.stringify(i.proposedMakes),i.installationPriority,i.priority,i.leadTimeDays,i.remarks];

async function writeRevisions(c:PoolConnection,itemId:string,input:TdsItemInput){
  await c.execute('DELETE FROM tracker_tds_revisions WHERE item_id=?',[itemId]);
  for(const r of input.revisions)await c.execute('INSERT INTO tracker_tds_revisions (item_id,revision,target_date,submission_date,status,reply_date,comment) VALUES (?,?,?,?,?,?,?)',[itemId,r.revision,r.targetDate,r.submissionDate,r.status,r.replyDate,r.comment]);
}

/** The material details shared with the Procurement tracker. */
const material=(i:TdsItemInput):Material=>({service:i.service,documentNo:i.documentNo,description:i.description,quantity:i.quantity,unit:i.unit,tenderMakes:i.tenderMakes,installationPriority:i.installationPriority,priority:i.priority,leadTimeDays:i.leadTimeDays});

async function loadItem(c:PoolConnection,id:string){
  const [rows]=await c.query<RowDataPacket[]>('SELECT * FROM tracker_tds_items WHERE id=?',[id]);
  if(!rows.length)return null;
  const [revs]=await c.query<RowDataPacket[]>('SELECT * FROM tracker_tds_revisions WHERE item_id=? ORDER BY revision',[id]);
  return toItem(rows[0],revs);
}

const ensureProject=(c:Pick<PoolConnection,'query'|'execute'>,projectId:string):Promise<TdsProject>=>ensureTrackerProject(c,projectId,()=>new TdsValidationError('Project not found.',404));

export async function readTds(projectId:string|null):Promise<TdsPayload>{
  if(!idValid(projectId))throw new TdsValidationError('Open the TDS tracker from a project.');
  const pool=trackerPool();
  const project=await ensureProject(pool,projectId);
  const [rows]=await pool.query<RowDataPacket[]>('SELECT * FROM tracker_tds_items WHERE project_id=? ORDER BY position',[project.id]);
  const [revs]=await pool.query<RowDataPacket[]>('SELECT r.* FROM tracker_tds_revisions r JOIN tracker_tds_items i ON i.id=r.item_id WHERE i.project_id=? ORDER BY r.item_id,r.revision',[project.id]);
  const byItem=new Map<string,RowDataPacket[]>();
  for(const r of revs){const list=byItem.get(r.item_id)??[];list.push(r);byItem.set(r.item_id,list);}
  return {projects:[project],project,items:rows.map(r=>toItem(r,byItem.get(r.id)??[])),procurementMakes:await readProcurementMakes(project.id)};
}

/** Final make chosen in the Procurement tracker, per Document No. Empty when that tracker is not set up. */
async function readProcurementMakes(projectId:string):Promise<Record<string,string>>{
  try{
    const [rows]=await trackerPool().query<RowDataPacket[]>("SELECT document_no,final_make FROM tracker_procurement_items WHERE project_id=? AND final_make<>''",[projectId]);
    return Object.fromEntries(rows.map(r=>[r.document_no,r.final_make]));
  }catch(error:any){if(error?.code==='ER_NO_SUCH_TABLE')return {};throw error;}
}

export async function createTds(projectId:unknown,raw:unknown):Promise<TdsItem>{
  if(!idValid(projectId))throw new TdsValidationError('Select a project.');
  const input=validateItemInput(raw);
  return transaction(async c=>{
    await ensureProject(c,projectId);
    await c.query('SELECT id FROM tracker_projects WHERE id=? FOR UPDATE',[projectId]);
    const [max]=await c.query<RowDataPacket[]>('SELECT COALESCE(MAX(position)+1,0) AS next FROM tracker_tds_items WHERE project_id=?',[projectId]);
    const id=randomUUID();
    await c.execute('INSERT INTO tracker_tds_items (id,project_id,position,s_no,service,document_no,description,quantity,unit,tender_makes,proposed_makes,installation_priority,priority,lead_time_days,remarks) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',[id,projectId,Number(max[0].next),...itemColumns(input)]);
    await writeRevisions(c,id,input);
    await syncMaterial(c,'procurement',projectId,material(input));
    return (await loadItem(c,id))!;
  });
}

async function applyUpdate(c:PoolConnection,id:string,version:number,input:TdsItemInput){
  const [before]=await c.query<RowDataPacket[]>('SELECT project_id,document_no FROM tracker_tds_items WHERE id=?',[id]);
  const [result]=await c.execute<ResultSetHeader>('UPDATE tracker_tds_items SET s_no=?,service=?,document_no=?,description=?,quantity=?,unit=?,tender_makes=?,proposed_makes=?,installation_priority=?,priority=?,lead_time_days=?,remarks=?,version=version+1 WHERE id=? AND version=?',[...itemColumns(input),id,version]);
  if(!result.affectedRows)throw new TdsValidationError(`${input.documentNo} was changed or deleted by someone else. Reload and try again.`,409);
  await writeRevisions(c,id,input);
  await syncMaterial(c,'procurement',before[0].project_id,material(input),before[0].document_no);
  return (await loadItem(c,id))!;
}

export async function updateTds(id:unknown,version:unknown,raw:unknown):Promise<TdsItem>{
  if(!idValid(id)||typeof version!=='number'||!Number.isInteger(version))throw new TdsValidationError('Invalid TDS item.');
  const input=validateItemInput(raw);
  return transaction(c=>applyUpdate(c,id,version,input));
}

/** Saves several edited rows at once (the "Save" button). All rows are saved, or none. */
export async function updateManyTds(changes:unknown):Promise<TdsItem[]>{
  if(!Array.isArray(changes)||!changes.length||changes.length>500)throw new TdsValidationError('There are no changes to save.');
  const parsed=changes.map((change:any)=>{
    if(!idValid(change?.id)||typeof change?.version!=='number'||!Number.isInteger(change.version))throw new TdsValidationError('Invalid TDS item.');
    return {id:change.id as string,version:change.version as number,input:validateItemInput(change.item)};
  });
  return transaction(async c=>{const saved:TdsItem[]=[];for(const p of parsed)saved.push(await applyUpdate(c,p.id,p.version,p.input));return saved;});
}

export async function deleteTds(id:unknown,version:unknown){
  if(!idValid(id)||typeof version!=='number'||!Number.isInteger(version))throw new TdsValidationError('Invalid TDS item.');
  await transaction(async c=>{
    const [rows]=await c.query<RowDataPacket[]>('SELECT project_id,document_no FROM tracker_tds_items WHERE id=? AND version=? FOR UPDATE',[id,version]);
    if(!rows.length)throw new TdsValidationError('This item was changed or deleted by someone else. Reload and try again.',409);
    await c.execute('DELETE FROM tracker_tds_items WHERE id=?',[id]);
    await deleteMaterial(c,'procurement',rows[0].project_id,rows[0].document_no);
  });
}

export function tdsError(error:unknown){
  if(error instanceof TdsValidationError)return {status:error.status,error:error.message};
  return databaseError(error,'TDS tracker');
}

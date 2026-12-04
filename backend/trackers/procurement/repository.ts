import {randomUUID} from 'node:crypto';
import type {PoolConnection, RowDataPacket, ResultSetHeader} from 'mysql2/promise';
import {trackerPool} from '../db';
import {syncMaterial,deleteMaterial,type Material} from '../material-sync';
import {idValid,versionValid,transaction,ensureProject as ensureTrackerProject,databaseError} from '../common';
import {validateItemInput,ProcValidationError,type ProcItem,type ProcItemInput,type ProcPayload,type ProcProject,type ProcFieldKey,type TdsLink} from '../../../frontend/trackers/procurement/schema';

// Item field → column. Order here is the order of the INSERT / UPDATE placeholders.
const COLUMNS:[ProcFieldKey,string][]=[
  ['sNo','s_no'],['service','service'],['documentNo','document_no'],['description','description'],['installationPriority','installation_priority'],['priority','priority'],
  ['boqQty','boq_qty'],['unit','unit'],['tenderMakes','tender_makes'],['finalMake','final_make'],['vendor','vendor'],['leadTimeDays','lead_time_days'],
  ['rfqDate','rfq_date'],['quotesReceived','quotes_received'],['rfqStatus','rfq_status'],['rfqTargetDate','rfq_target_date'],
  ['comparisonDate','comparison_date'],['comparisonStatus','comparison_status'],['comparisonTargetDate','comparison_target_date'],
  ['poTargetDate','po_target_date'],['orderType','order_type'],['poNo','po_no'],['poDate','po_date'],['orderQty','order_qty'],['orderValue','order_value'],
  ['indentNo','indent_no'],['indentDate','indent_date'],['indentQty','indent_qty'],['mfgClearanceDate','mfg_clearance_date'],['remarks','remarks'],
];
const DECIMALS=new Set(['order_qty','order_value','indent_qty']);
// Columns added after the first release (see migrate.mjs). Until `npm run db:setup` adds them, the tracker
// still loads and saves everything else; these fields read as empty and cannot be saved.
const NEWER=new Set(['priority','rfq_status','rfq_target_date','comparison_target_date']);
let missing:Set<string>|null=null;
async function missingColumns(c:Pick<PoolConnection,'query'>){
  if(missing&&!missing.size)return missing;
  const [rows]=await c.query<RowDataPacket[]>("SELECT COLUMN_NAME AS c FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='tracker_procurement_items'");
  const present=new Set(rows.map(r=>r.c as string));
  return missing=new Set([...NEWER].filter(c=>!present.has(c)));
}
/** Columns to write, and their values. Refuses values for a column the database does not have yet. */
async function writable(c:Pick<PoolConnection,'query'>,i:ProcItemInput){
  const gone=await missingColumns(c),cols=COLUMNS.filter(([,col])=>!gone.has(col));
  const lost=COLUMNS.filter(([k,col])=>gone.has(col)&&i[k]!==null&&i[k]!=='');
  if(lost.length)throw new ProcValidationError(`The database needs an update before ${lost.map(([k])=>k==='priority'?'priority':k==='rfqStatus'?'RFQ status':k==='rfqTargetDate'?'RFQ target date':'comparison target date').join(', ')} can be saved. Run "npm run db:setup" once.`);
  return {cols,values:cols.map(([k])=>i[k])};
}
const num=(v:unknown)=>v===null||v===undefined?null:Number(v);   // mysql2 returns DECIMAL as a string

function toItem(row:RowDataPacket,lots:RowDataPacket[]):ProcItem{
  const fields=Object.fromEntries(COLUMNS.map(([k,c])=>[k,DECIMALS.has(c)?num(row[c]):row[c]??null]));
  return {
    ...(fields as Omit<ProcItemInput,'lots'>),
    id:row.id,projectId:row.project_id,position:row.position,version:row.version,
    lots:lots.map(l=>({lot:l.lot,requiredQty:num(l.required_qty),requiredBy:l.required_by,deliveredQty:num(l.delivered_qty),deliveryDate:l.delivery_date,dcNo:l.dc_no})),
  };
}

async function writeLots(c:PoolConnection,itemId:string,input:ProcItemInput){
  await c.execute('DELETE FROM tracker_procurement_lots WHERE item_id=?',[itemId]);
  for(const l of input.lots)await c.execute('INSERT INTO tracker_procurement_lots (item_id,lot,required_qty,required_by,delivered_qty,delivery_date,dc_no) VALUES (?,?,?,?,?,?,?)',[itemId,l.lot,l.requiredQty,l.requiredBy,l.deliveredQty,l.deliveryDate,l.dcNo]);
}

/** The material details shared with the TDS tracker. */
const material=(i:ProcItemInput):Material=>({service:i.service,documentNo:i.documentNo,description:i.description,quantity:i.boqQty,unit:i.unit,tenderMakes:i.tenderMakes,installationPriority:i.installationPriority,priority:i.priority,leadTimeDays:i.leadTimeDays});

async function loadItem(c:PoolConnection,id:string){
  const [rows]=await c.query<RowDataPacket[]>('SELECT * FROM tracker_procurement_items WHERE id=?',[id]);
  if(!rows.length)return null;
  const [lots]=await c.query<RowDataPacket[]>('SELECT * FROM tracker_procurement_lots WHERE item_id=? ORDER BY lot',[id]);
  return toItem(rows[0],lots);
}

const ensureProject=(c:Pick<PoolConnection,'query'|'execute'>,projectId:string):Promise<ProcProject>=>ensureTrackerProject(c,projectId,()=>new ProcValidationError('Project not found.',404));

/** Latest TDS status + proposed makes per Document No. Empty when the TDS tracker is not set up. */
async function readTdsLinks(projectId:string):Promise<Record<string,TdsLink>>{
  try{
    const [rows]=await trackerPool().query<RowDataPacket[]>(
      `SELECT i.document_no,i.proposed_makes,i.priority,r.status FROM tracker_tds_items i
       LEFT JOIN tracker_tds_revisions r ON r.item_id=i.id AND r.revision=(SELECT MAX(x.revision) FROM tracker_tds_revisions x WHERE x.item_id=i.id)
       WHERE i.project_id=?`,[projectId]);
    const makes=(v:string)=>{try{const l=JSON.parse(v);return Array.isArray(l)?l.map(String):[];}catch{return v?[v]:[];}};
    return Object.fromEntries(rows.map(r=>[r.document_no,{status:r.status??null,makes:makes(r.proposed_makes),priority:r.priority??null}]));
  }catch(error:any){if(error?.code==='ER_NO_SUCH_TABLE')return {};throw error;}
}

export async function readProcurement(projectId:string|null):Promise<ProcPayload>{
  if(!idValid(projectId))throw new ProcValidationError('Open the procurement tracker from a project.');
  const pool=trackerPool();
  const project=await ensureProject(pool,projectId);
  const [rows]=await pool.query<RowDataPacket[]>('SELECT * FROM tracker_procurement_items WHERE project_id=? ORDER BY position',[project.id]);
  const [lots]=await pool.query<RowDataPacket[]>('SELECT l.* FROM tracker_procurement_lots l JOIN tracker_procurement_items i ON i.id=l.item_id WHERE i.project_id=? ORDER BY l.item_id,l.lot',[project.id]);
  const byItem=new Map<string,RowDataPacket[]>();
  for(const l of lots){const list=byItem.get(l.item_id)??[];list.push(l);byItem.set(l.item_id,list);}
  return {project,items:rows.map(r=>toItem(r,byItem.get(r.id)??[])),tds:await readTdsLinks(project.id)};
}

export async function createProcurement(projectId:unknown,raw:unknown):Promise<ProcItem>{
  if(!idValid(projectId))throw new ProcValidationError('Select a project.');
  const input=validateItemInput(raw);
  return transaction(async c=>{
    await ensureProject(c,projectId);
    await c.query('SELECT id FROM tracker_projects WHERE id=? FOR UPDATE',[projectId]);
    const [max]=await c.query<RowDataPacket[]>('SELECT COALESCE(MAX(position)+1,0) AS next FROM tracker_procurement_items WHERE project_id=?',[projectId]);
    const id=randomUUID();
    const w=await writable(c,input);
    await c.execute(`INSERT INTO tracker_procurement_items (id,project_id,position,${w.cols.map(([,col])=>col).join(',')}) VALUES (?,?,?,${w.cols.map(()=>'?').join(',')})`,[id,projectId,Number(max[0].next),...w.values]);
    await writeLots(c,id,input);
    await syncMaterial(c,'tds',projectId,material(input));
    return (await loadItem(c,id))!;
  });
}

async function applyUpdate(c:PoolConnection,id:string,version:number,input:ProcItemInput){
  const [before]=await c.query<RowDataPacket[]>('SELECT project_id,document_no FROM tracker_procurement_items WHERE id=?',[id]);
  const w=await writable(c,input);
  const [result]=await c.execute<ResultSetHeader>(`UPDATE tracker_procurement_items SET ${w.cols.map(([,col])=>`${col}=?`).join(',')},version=version+1 WHERE id=? AND version=?`,[...w.values,id,version]);
  if(!result.affectedRows)throw new ProcValidationError(`${input.documentNo} was changed or deleted by someone else. Reload and try again.`,409);
  await writeLots(c,id,input);
  await syncMaterial(c,'tds',before[0].project_id,material(input),before[0].document_no);
  return (await loadItem(c,id))!;
}

export async function updateProcurement(id:unknown,version:unknown,raw:unknown):Promise<ProcItem>{
  if(!idValid(id)||!versionValid(version))throw new ProcValidationError('Invalid procurement item.');
  const input=validateItemInput(raw);
  return transaction(c=>applyUpdate(c,id,version,input));
}

/** Saves several edited rows at once (the "Save" button). All rows are saved, or none. */
export async function updateManyProcurement(changes:unknown):Promise<ProcItem[]>{
  if(!Array.isArray(changes)||!changes.length||changes.length>500)throw new ProcValidationError('There are no changes to save.');
  const parsed=changes.map((change:any)=>{
    if(!idValid(change?.id)||!versionValid(change?.version))throw new ProcValidationError('Invalid procurement item.');
    return {id:change.id as string,version:change.version as number,input:validateItemInput(change.item)};
  });
  return transaction(async c=>{const saved:ProcItem[]=[];for(const p of parsed)saved.push(await applyUpdate(c,p.id,p.version,p.input));return saved;});
}

export async function deleteProcurement(id:unknown,version:unknown){
  if(!idValid(id)||!versionValid(version))throw new ProcValidationError('Invalid procurement item.');
  await transaction(async c=>{
    const [rows]=await c.query<RowDataPacket[]>('SELECT project_id,document_no FROM tracker_procurement_items WHERE id=? AND version=? FOR UPDATE',[id,version]);
    if(!rows.length)throw new ProcValidationError('This item was changed or deleted by someone else. Reload and try again.',409);
    await c.execute('DELETE FROM tracker_procurement_items WHERE id=?',[id]);
    await deleteMaterial(c,'tds',rows[0].project_id,rows[0].document_no);
  });
}

export function procurementError(error:unknown){
  if(error instanceof ProcValidationError)return {status:error.status,error:error.message};
  return databaseError(error,'Procurement tracker');
}

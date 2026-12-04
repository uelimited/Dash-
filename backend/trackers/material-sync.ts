import {randomUUID} from 'node:crypto';
import type {PoolConnection, RowDataPacket} from 'mysql2/promise';

/**
 * TDS and Procurement track the same list of materials. A material added, changed or deleted in one
 * of them is added, changed or deleted in the other, inside the same database transaction, matched
 * by Document No. Only the material's own details are shared; TDS revisions and procurement
 * dates / lots stay with their own tracker. Drawing and WMS are not linked.
 */
export type Material={
  service:string;documentNo:string;description:string;quantity:string;unit:string;
  tenderMakes:string;installationPriority:string|null;priority:string|null;leadTimeDays:number|null;
};
export type MaterialTracker='tds'|'procurement';

const TABLES={
  tds:{table:'tracker_tds_items',qty:'quantity',extra:{proposed_makes:'[]',remarks:''}},
  procurement:{table:'tracker_procurement_items',qty:'boq_qty',extra:{tender_makes:'',remarks:''}},
} as const;

const shared=(qty:string)=>[['service','service'],['documentNo','document_no'],['description','description'],['quantity',qty],
  ['unit','unit'],['tenderMakes','tender_makes'],['installationPriority','installation_priority'],['priority','priority'],['leadTimeDays','lead_time_days']] as [keyof Material,string][];

/** Columns the table really has: a column added by a newer schema.sql is skipped until `npm run db:setup` adds it. */
const known=new Map<string,Set<string>>();
async function columnsOf(c:PoolConnection,table:string){
  const cached=known.get(table);if(cached)return cached;
  const [rows]=await c.query<RowDataPacket[]>('SELECT COLUMN_NAME AS c FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=?',[table]);
  const set=new Set(rows.map(r=>r.c as string));
  if(set.has('priority'))known.set(table,set);   // cache only once the table is up to date
  return set;
}

/**
 * Writes a material to the other tracker: updates the row with `previousDocumentNo` (or the same
 * Document No.), or adds it at the end of the sheet when it is not there yet.
 */
export async function syncMaterial(c:PoolConnection,to:MaterialTracker,projectId:string,material:Material,previousDocumentNo?:string|null){
  const {table,qty,extra}=TABLES[to],present=await columnsOf(c,table),cols=shared(qty).filter(([,col])=>present.has(col));
  const [rows]=await c.query<RowDataPacket[]>(`SELECT * FROM ${table} WHERE project_id=? AND document_no IN (?,?) FOR UPDATE`,
    [projectId,previousDocumentNo??material.documentNo,material.documentNo]);
  const row=rows.find(r=>r.document_no===(previousDocumentNo??material.documentNo))??rows.find(r=>r.document_no===material.documentNo);
  if(row){
    if(cols.every(([k,col])=>(row[col]??null)===(material[k]??null)))return;
    await c.execute(`UPDATE ${table} SET ${cols.map(([,col])=>`${col}=?`).join(',')},version=version+1 WHERE id=?`,[...cols.map(([k])=>material[k]),row.id]);
    return;
  }
  const [max]=await c.query<RowDataPacket[]>(`SELECT COALESCE(MAX(position)+1,0) AS next FROM ${table} WHERE project_id=?`,[projectId]);
  const more=Object.entries(extra).filter(([col])=>!cols.some(([,c2])=>c2===col));
  const names=['id','project_id','position',...cols.map(([,col])=>col),...more.map(([col])=>col)];
  await c.execute(`INSERT INTO ${table} (${names.join(',')}) VALUES (${names.map(()=>'?').join(',')})`,
    [randomUUID(),projectId,Number(max[0].next),...cols.map(([k])=>material[k]),...more.map(([,v])=>v)]);
}

/** Deletes the material with this Document No. from the other tracker (its revisions / lots go with it). */
export async function deleteMaterial(c:PoolConnection,from:MaterialTracker,projectId:string,documentNo:string){
  await c.execute(`DELETE FROM ${TABLES[from].table} WHERE project_id=? AND document_no=?`,[projectId,documentNo]);
}

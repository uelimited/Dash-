// Makes the TDS and Procurement trackers of a project hold the same materials, in the same order.
// A material that is in only one of them is copied to the other (service, document no., description,
// quantity, unit, tender makes, installation priority, lead time). Nothing is deleted.
// Usage: npm run tracker:materials:sync -- --project "<project code>" [--dry-run]
import {randomUUID} from 'node:crypto';
import mysql from 'mysql2/promise';
import {readConfig} from '../mysql/config.mjs';

const args=process.argv.slice(2),at=args.indexOf('--project'),project=at>=0?args[at+1]:null,dryRun=args.includes('--dry-run');
if(!project){console.error('Add --project "<project code>" (the code shown on the Dash home page).');process.exit(1);}

const TDS={table:'tracker_tds_items',qty:'quantity',extra:{proposed_makes:'[]',remarks:''}};
const PROC={table:'tracker_procurement_items',qty:'boq_qty',extra:{remarks:''}};
const SHARED=['service','document_no','description','unit','tender_makes','installation_priority','lead_time_days'];

const db=await mysql.createConnection(readConfig());
try{
  await db.beginTransaction();
  const [dash]=await db.query('SELECT id,name,code FROM tracker_projects WHERE id=? OR LOWER(code)=LOWER(?)',[project,project]);
  if(dash.length!==1)throw new Error(`No single tracker project matches "${project}".`);
  const {id:projectId,name,code}=dash[0];
  const read=async t=>(await db.query(`SELECT * FROM ${t.table} WHERE project_id=? ORDER BY position FOR UPDATE`,[projectId]))[0];
  const tds=await read(TDS),proc=await read(PROC);

  // Combined order: procurement's order, with TDS-only materials placed after the material that precedes them in TDS.
  const order=proc.map(r=>r.document_no);
  tds.forEach((r,i)=>{if(order.includes(r.document_no))return;const prev=i?order.indexOf(tds[i-1].document_no):-1;order.splice(prev+1,0,r.document_no);});

  const copy=async(to,from,row)=>{
    const values={...Object.fromEntries(SHARED.map(c=>[c,row[c]])),[to.qty]:row[from.qty],...to.extra};
    const cols=Object.keys(values);
    if(!dryRun)await db.execute(`INSERT INTO ${to.table} (id,project_id,position,${cols.join(',')}) VALUES (?,?,0,${cols.map(()=>'?').join(',')})`,[randomUUID(),projectId,...cols.map(c=>values[c])]);
    return row.document_no;
  };
  const toTds=[],toProc=[];
  for(const r of proc)if(!tds.some(x=>x.document_no===r.document_no))toTds.push(await copy(TDS,PROC,r));
  for(const r of tds)if(!proc.some(x=>x.document_no===r.document_no))toProc.push(await copy(PROC,TDS,r));
  if(!dryRun)for(const t of [TDS,PROC])for(const [i,doc] of order.entries())
    await db.execute(`UPDATE ${t.table} SET position=? WHERE project_id=? AND document_no=?`,[i,projectId,doc]);

  if(dryRun)await db.rollback();else await db.commit();
  console.log(`${name} (${code}): ${order.length} materials in both trackers${dryRun?' (dry run, nothing saved)':''}.`);
  if(toTds.length)console.log(`Added to TDS: ${toTds.join(', ')}`);
  if(toProc.length)console.log(`Added to Procurement: ${toProc.join(', ')}`);
}catch(error){
  await db.rollback();
  console.error(error.code==='ER_NO_SUCH_TABLE'?'A tracker table is missing. Run "npm run db:setup" first.':error.message);
  process.exitCode=1;
}finally{await db.end();}

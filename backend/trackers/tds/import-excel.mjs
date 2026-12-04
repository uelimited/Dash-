// Imports a TDS tracker in MAS Excel format into MySQL.
// Usage (from the Dash folder):
//   npm run tracker:tds:import -- "C:\path\to\TDS_Tracker_MAS_Format.xlsx" --project "<project code from the Dash home page>" [--replace]
// Without --replace, an existing project that already has TDS items is left untouched.
import {randomUUID} from 'node:crypto';
import mysql from 'mysql2/promise';
import {readConfig} from '../../mysql/config.mjs';
import {openWorkbook,readSheet,text,oneOf,int,date,quantity} from '../xlsx.mjs';

const SERVICES=['FPS','PHE','ELE','FAVA','HVAC'];
const STATUSES=['Under Review','Approved','Approved with Comments','Rejected'];
const warnings=[];
const FIXES=['First Fix','Second Fix','Third Fix','Last Fix'];
// "Third Fix" is no longer used: Excel rows that still say it come in as "Last Fix".
const lastFix=v=>v==='Third Fix'?'Last Fix':v;

const args=process.argv.slice(2);
const flag=name=>{const i=args.indexOf(name);if(i<0)return null;const v=args[i+1];args.splice(i,2);return v;};
const option=name=>{const i=args.indexOf(name);if(i>=0)args.splice(i,1);return i>=0;};
const replace=option('--replace'),dryRun=option('--dry-run');
const projectArg=flag('--project');
const file=args[0];
if(!file){console.error('Give the path of the TDS Excel file.');process.exit(1);}
if(!projectArg&&!args.includes('--dry-run')&&!process.argv.includes('--dry-run')){console.error('Add --project "<project code>" (the code shown on the Dash home page).');process.exit(1);}

// Splits "Make A / Make B" on slashes outside brackets; more than 2 makes are kept together as one entry.
function makes(v){
  const t=text(v);if(!t)return [];
  const parts=[];let depth=0,cur='';
  for(const ch of t){if('(['.includes(ch))depth++;if(')]'.includes(ch))depth=Math.max(0,depth-1);if(ch==='/'&&!depth){parts.push(cur);cur='';}else cur+=ch;}
  parts.push(cur);
  const list=parts.map(p=>p.trim()).filter(Boolean);
  return list.length<=2?list:[t];
}
function status(v,row){
  const t=text(v);if(!t)return null;
  const s=oneOf(t,STATUSES);
  if(!s)warnings.push(`Row ${row}: status "${t}" is not used in Dash any more and was left empty.`);
  return s;
}

// Column layout of the MAS sheet (header in rows 1–2, data from row 3).
const REVISION_COLUMNS=[['O','P','Q'],['R','S','T'],['U','V','W']];
function parseItems(rows){
  const items=[];
  for(let n=3;;n++){
    const c=rows.get(n)??{};
    const documentNo=text(c.D);
    if(!documentNo)break;               // first row without a Document No. ends the data (the MAS Summary block sits below)
    const service=text(c.C).toUpperCase();
    if(!SERVICES.includes(service))throw new Error(`Row ${n}: unknown service "${c.C}".`);
    // Target / submission dates in the sheet belong to R0; R1 and R2 only carry replies.
    const revisions=REVISION_COLUMNS.map(([s,d,m],revision)=>({revision,targetDate:revision?null:date(c.M),submissionDate:revision?null:date(c.N),status:status(c[s],n),replyDate:date(c[d]),comment:text(c[m])}))
      .filter(r=>r.revision===0||r.status||r.replyDate||r.comment);
    const latest=status(c.L,n);
    if(latest&&!revisions.some(r=>r.status))revisions[0].status=latest;
    items.push({sNo:int(c.B),service,documentNo,description:text(c.E),quantity:quantity(c.F),unit:text(c.G),tenderMakes:text(c.H),proposedMakes:makes(c.I),
      installationPriority:lastFix(oneOf(c.J,FIXES)),priority:oneOf(c.K,['A','B','C']),leadTimeDays:int(c.X),remarks:text(c.Y),revisions});
  }
  const dup=items.map(i=>i.documentNo).find((d,i,a)=>a.indexOf(d)!==i);
  if(dup)throw new Error(`Document No. "${dup}" appears more than once.`);
  return items;
}

// --- run -----------------------------------------------------------------------
const files=openWorkbook(file);
const rows=readSheet(files,'MAS');
const items=parseItems(rows);
if(!items.length)throw new Error('No TDS rows were found in the MAS sheet.');
if(dryRun){
  console.log(JSON.stringify({count:items.length,first:items[0],sample:items.slice(20,23).map(i=>[i.sNo,i.documentNo,i.quantity,i.revisions[0].targetDate,i.revisions.length]),warnings},null,1));
  process.exit(0);
}
const db=await mysql.createConnection(readConfig());
try{
  await db.beginTransaction();
  // TDS data always belongs to a project created on the Dash home page.
  const [dash]=await db.query('SELECT id,name,code FROM dash_projects WHERE id=? OR LOWER(code)=LOWER(?)',[projectArg,projectArg]);
  if(dash.length!==1)throw new Error(`No single Dash project matches "${projectArg}". Use the project code shown on the home page.`);
  const {id:projectId,name,code}=dash[0];
  await db.execute('INSERT IGNORE INTO tracker_projects (id,code,name) VALUES (?,?,?)',[projectId,code,name]);
  const [[{count}]]=await db.query('SELECT COUNT(*) AS count FROM tracker_tds_items WHERE project_id=?',[projectId]);
  if(count&&!replace)throw new Error(`Project ${code} already has ${count} TDS items. Re-run with --replace to overwrite them.`);
  await db.execute('DELETE FROM tracker_tds_items WHERE project_id=?',[projectId]);
  for(const [position,i] of items.entries()){
    const id=randomUUID();
    await db.execute('INSERT INTO tracker_tds_items (id,project_id,position,s_no,service,document_no,description,quantity,unit,tender_makes,proposed_makes,installation_priority,priority,lead_time_days,remarks) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
      [id,projectId,position,i.sNo,i.service,i.documentNo,i.description,i.quantity,i.unit,i.tenderMakes,JSON.stringify(i.proposedMakes),i.installationPriority,i.priority,i.leadTimeDays,i.remarks]);
    for(const r of i.revisions)await db.execute('INSERT INTO tracker_tds_revisions (item_id,revision,target_date,submission_date,status,reply_date,comment) VALUES (?,?,?,?,?,?,?)',[id,r.revision,r.targetDate,r.submissionDate,r.status,r.replyDate,r.comment]);
  }
  await db.commit();
  const perService=SERVICES.map(s=>`${s} ${items.filter(i=>i.service===s).length}`).join(', ');
  for(const w of warnings)console.warn(w);
  console.log(`Imported ${items.length} TDS items into ${name} (${code}): ${perService}.`);
}catch(error){
  await db.rollback();
  console.error(error.code==='ER_NO_SUCH_TABLE'?'Tracker tables are missing. Run "npm run db:setup" first.':error.message);
  process.exitCode=1;
}finally{await db.end();}

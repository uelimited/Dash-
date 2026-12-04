// Imports a Procurement & Delivery tracker (Excel, sheet "Procurement Tracker") into MySQL.
// Usage (from the Dash folder):
//   npm run tracker:procurement:import -- "C:\path\to\Procurement_&_Delivery_Tracker.xlsx" --project "<project code from the Dash home page>" [--replace] [--dry-run]
// Without --replace, a project that already has procurement items is left untouched.
// Worked-out columns (Expected Delivery, Total Delivered, Balance, Delivery %, Current Stage) are not imported: Dash works them out.
// TDS Status is not imported either: Dash reads it live from the TDS tracker by Document No.
import {randomUUID} from 'node:crypto';
import mysql from 'mysql2/promise';
import {readConfig} from '../../mysql/config.mjs';
import {openWorkbook,readSheet,text,oneOf,int,num,date,quantity} from '../xlsx.mjs';

const SERVICES=['FPS','PHE','ELE','FAVA','HVAC'];
const FIXES=['First Fix','Second Fix','Third Fix','Last Fix'];
// "Third Fix" is no longer used: Excel rows that still say it come in as "Last Fix".
const lastFix=v=>v==='Third Fix'?'Last Fix':v;
const COMPARISON=['Under Preparation','Sent for Approval','Approved'];
const warnings=[];

const args=process.argv.slice(2);
const flag=name=>{const i=args.indexOf(name);if(i<0)return null;const v=args[i+1];args.splice(i,2);return v;};
const option=name=>{const i=args.indexOf(name);if(i>=0)args.splice(i,1);return i>=0;};
const replace=option('--replace'),dryRun=option('--dry-run');
const projectArg=flag('--project');
const file=args[0];
if(!file){console.error('Give the path of the procurement tracker Excel file.');process.exit(1);}
if(!projectArg&&!dryRun){console.error('Add --project "<project code>" (the code shown on the Dash home page).');process.exit(1);}

function pick(v,list,label,row){
  const t=text(v);if(!t)return null;
  const found=oneOf(t,list);
  if(!found)warnings.push(`Row ${row}: ${label} "${t}" is not a Dash option and was left empty.`);
  return found;
}

// Column layout of the "Procurement Tracker" sheet: group header in row 1, column names in row 2, data from row 3.
const LOT_COLUMNS=[['AC','AD','AE','AF','AG'],['AH','AI','AJ','AK','AL'],['AM','AN','AO','AP','AQ']];
function parseItems(rows){
  const header=rows.get(2)??{};
  if(text(header.D)!=='Document No.'||text(header.U)!=='PO / LOI Date'||text(header.AA)!=='Mfg. Clearance Date')
    throw new Error('This does not look like the Procurement & Delivery tracker layout (row 2 headers differ). Nothing was imported.');
  const items=[];
  for(let n=3;;n++){
    const c=rows.get(n)??{};
    const documentNo=text(c.D);
    if(!documentNo)break;
    const service=text(c.C).toUpperCase();
    if(!SERVICES.includes(service))throw new Error(`Row ${n}: unknown service "${c.C}".`);
    const lots=LOT_COLUMNS.map(([rq,rb,dq,dd,dc],i)=>({lot:i+1,requiredQty:num(c[rq]),requiredBy:date(c[rb]),deliveredQty:num(c[dq]),deliveryDate:date(c[dd]),dcNo:text(c[dc])}))
      .filter(l=>l.requiredQty!==null||l.requiredBy||l.deliveredQty!==null||l.deliveryDate||l.dcNo);
    items.push({
      sNo:int(c.B),service,documentNo,description:text(c.E),installationPriority:lastFix(pick(c.F,FIXES,'priority',n)),boqQty:quantity(c.G),unit:text(c.H),
      tenderMakes:text(c.I),finalMake:text(c.J),vendor:text(c.K),leadTimeDays:int(c.M),
      rfqDate:date(c.N),quotesReceived:int(c.O),comparisonDate:date(c.P),comparisonStatus:pick(c.Q,COMPARISON,'comparison status',n),
      poTargetDate:date(c.R),orderType:pick(c.S,['PO','LOI'],'PO / LOI',n),poNo:text(c.T),poDate:date(c.U),orderQty:num(c.V),orderValue:num(c.W),
      indentNo:text(c.X),indentDate:date(c.Y),indentQty:num(c.Z),mfgClearanceDate:date(c.AA),remarks:text(c.AV),lots,
    });
  }
  const dup=items.map(i=>i.documentNo).find((d,i,a)=>a.indexOf(d)!==i);
  if(dup)throw new Error(`Document No. "${dup}" appears more than once.`);
  return items;
}

const COLUMNS=[['sNo','s_no'],['service','service'],['documentNo','document_no'],['description','description'],['installationPriority','installation_priority'],
  ['boqQty','boq_qty'],['unit','unit'],['tenderMakes','tender_makes'],['finalMake','final_make'],['vendor','vendor'],['leadTimeDays','lead_time_days'],
  ['rfqDate','rfq_date'],['quotesReceived','quotes_received'],['comparisonDate','comparison_date'],['comparisonStatus','comparison_status'],
  ['poTargetDate','po_target_date'],['orderType','order_type'],['poNo','po_no'],['poDate','po_date'],['orderQty','order_qty'],['orderValue','order_value'],
  ['indentNo','indent_no'],['indentDate','indent_date'],['indentQty','indent_qty'],['mfgClearanceDate','mfg_clearance_date'],['remarks','remarks']];

// --- run -----------------------------------------------------------------------
const items=parseItems(readSheet(openWorkbook(file),'Procurement Tracker'));
if(!items.length)throw new Error('No rows were found in the "Procurement Tracker" sheet.');
if(dryRun){
  console.log(JSON.stringify({count:items.length,first:items[0],withLots:items.filter(i=>i.lots.length).length,ordered:items.filter(i=>i.poDate).length,warnings},null,1));
  process.exit(0);
}
const db=await mysql.createConnection(readConfig());
try{
  await db.beginTransaction();
  const [dash]=await db.query('SELECT id,name,code FROM dash_projects WHERE id=? OR LOWER(code)=LOWER(?)',[projectArg,projectArg]);
  if(dash.length!==1)throw new Error(`No single Dash project matches "${projectArg}". Use the project code shown on the home page.`);
  const {id:projectId,name,code}=dash[0];
  await db.execute('INSERT IGNORE INTO tracker_projects (id,code,name) VALUES (?,?,?)',[projectId,code,name]);
  const [[{count}]]=await db.query('SELECT COUNT(*) AS count FROM tracker_procurement_items WHERE project_id=?',[projectId]);
  if(count&&!replace)throw new Error(`Project ${code} already has ${count} procurement items. Re-run with --replace to overwrite them.`);
  await db.execute('DELETE FROM tracker_procurement_items WHERE project_id=?',[projectId]);
  for(const [position,i] of items.entries()){
    const id=randomUUID();
    await db.execute(`INSERT INTO tracker_procurement_items (id,project_id,position,${COLUMNS.map(([,c])=>c).join(',')}) VALUES (?,?,?,${COLUMNS.map(()=>'?').join(',')})`,
      [id,projectId,position,...COLUMNS.map(([k])=>i[k])]);
    for(const l of i.lots)await db.execute('INSERT INTO tracker_procurement_lots (item_id,lot,required_qty,required_by,delivered_qty,delivery_date,dc_no) VALUES (?,?,?,?,?,?,?)',
      [id,l.lot,l.requiredQty,l.requiredBy,l.deliveredQty,l.deliveryDate,l.dcNo]);
  }
  await db.commit();
  for(const w of warnings)console.warn(w);
  const perService=SERVICES.map(s=>`${s} ${items.filter(i=>i.service===s).length}`).join(', ');
  console.log(`Imported ${items.length} procurement items into ${name} (${code}): ${perService}.`);
}catch(error){
  await db.rollback();
  console.error(error.code==='ER_NO_SUCH_TABLE'?'Procurement tracker tables are missing. Run "npm run db:setup" first.':error.message);
  process.exitCode=1;
}finally{await db.end();}

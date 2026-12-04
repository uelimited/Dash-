// Imports a WMS (work method statement) tracker (Excel, sheet "MASTER_DASHBOARD") into MySQL.
//   npm run tracker:wms:import -- "C:\path\to\WMS_Tracker.xlsx" --project "<project code>" [--replace] [--dry-run]
// In the Excel sheet the "Critical" column holds P1–P3 and the "Priority" column holds CRITICAL: they are imported as Priority and Critical.
import {openWorkbook,readSheet,text,oneOf,date} from '../xlsx.mjs';
import {importArgs,saveItems} from '../flat-import.mjs';

const DISCIPLINES=['FPS','PHE','ELE','ELV','FAVA','HVAC'];
const STATUSES=['Pending','Under Review','Approved','Approved with Comments','Review & Resubmit','Rejected'];
// Older sheets also used these: Prepared = not submitted yet; Submitted / Under Revision = still with the consultant.
const STATUS_ALIASES={prepared:'Pending','not submitted':'Pending',submitted:'Under Review','under revision':'Under Review',
  'approved with comment':'Approved with Comments','revise & resubmit':'Review & Resubmit','revise and resubmit':'Review & Resubmit','review and resubmit':'Review & Resubmit'};
const status=(v,label,row)=>STATUS_ALIASES[text(v).toLowerCase()]??pick(v,STATUSES,label,row);
const {file,project,replace,dryRun}=importArgs();
const warnings=[];
const pick=(v,list,label,row)=>{const t=text(v);if(!t)return null;const found=oneOf(t,list);if(!found)warnings.push(`Row ${row}: ${label} "${t}" is not a Dash option and was left empty.`);return found;};

try{
  const rows=readSheet(openWorkbook(file),'MASTER_DASHBOARD');
  const h=rows.get(1)??{};
  if(text(h.C)!=='Document No.'||text(h.D)!=='Method Statement Title')throw new Error('This does not look like the WMS tracker layout (row 1 headers differ). Nothing was imported.');
  const items=[],seen=new Set();
  for(const [n,c] of [...rows].filter(([n])=>n>=2).sort((a,b)=>a[0]-b[0])){
    const document_no=text(c.C),title=text(c.D);if(!document_no&&!title)continue;
    if(!document_no||!title)throw new Error(`Row ${n}: Document No. and title are both required.`);
    if(seen.has(document_no))throw new Error(`Document No. "${document_no}" appears more than once.`);seen.add(document_no);
    const discipline=oneOf(c.B,DISCIPLINES);if(!discipline)throw new Error(`Row ${n}: unknown discipline "${text(c.B)}".`);
    const pf=[text(c.F),text(c.G)];
    items.push({discipline,title,document_no,priority:pf.map(x=>oneOf(x,['P1','P2','P3'])).find(Boolean)??null,critical:pf.some(x=>/critical/i.test(x))?1:0,
      status:status(c.E,'status',n)??'Pending',target_date:date(c.H),submission_date:date(c.I),review_status:status(c.J,'review status',n),
      approved_rev:text(c.K),approved_date:date(c.L),consultant_comments:text(c.M),remarks:text(c.N)});
  }
  await saveItems({table:'tracker_wms_items',label:'method statements',items,warnings,project,replace,dryRun,
    summary:DISCIPLINES.map(s=>`${s} ${items.filter(i=>i.discipline===s).length}`).filter(x=>!x.endsWith(' 0')).join(', ')});
}catch(error){console.error(error.message);process.exitCode=1;}

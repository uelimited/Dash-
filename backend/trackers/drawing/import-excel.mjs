// Imports a Drawing tracker (Excel, sheet "Drawing Tracker") into MySQL.
//   npm run tracker:drawing:import -- "C:\path\to\Drawing_Tracker.xlsx" --project "<project code>" [--replace] [--dry-run]
// "LATEST STATUS (auto)" columns are not imported: Dash works them out. S. No. is the row order.
import {openWorkbook,readSheet,text,oneOf,int,date} from '../xlsx.mjs';
import {importArgs,saveItems} from '../flat-import.mjs';

const SERVICES=['FPS','PHE','ELE','FAVA','HVAC','MEP (Coordinated)'];
const TYPES=["Shop Drawing","Coordinated Services","Builder's Work (Sleeves & Cut-outs)","Schematic / Riser","Panel GA & Wiring","Calculation / Report","Reference only (no submission)"];
const AREAS=['GF','L1','L2','L3','L4','L5','L6','L7','L8','L9','L10','L11','L12','Terrace','Super Terrace','Typical Floor','All Floors','Shafts','External','Fire Pump Room','PHE Pump Room','Site'];
const LODS=['LOD 100','LOD 200','LOD 300','LOD 350','LOD 400','LOD 500'];
const REVIEW=['Approved','Approved with Comments','Review & Resubmit','Rejected'];
const ASBUILT=['Submitted','Approved','Approved with Comments','Review & Resubmit'];
const REV_COLUMNS=[['R','S','T','U'],['V','W','X','Y'],['Z','AA','AB','AC'],['AD','AE','AF','AG']];

const {file,project,replace,dryRun}=importArgs();
const warnings=[];
const pick=(v,list,label,row)=>{const t=text(v);if(!t)return null;const found=oneOf(t,list);if(!found)warnings.push(`Row ${row}: ${label} "${t}" is not a Dash option and was left empty.`);return found;};

try{
  const rows=readSheet(openWorkbook(file),'Drawing Tracker');
  const h=rows.get(3)??{};
  if(text(h.F)!=='Drawing Title'||text(h.R)!=='R0 Submitted Date'||text(h.AQ)!=='Remarks')throw new Error('This does not look like the Drawing tracker layout (row 3 headers differ). Nothing was imported.');
  const items=[];
  for(const [n,c] of [...rows].filter(([n])=>n>=4).sort((a,b)=>a[0]-b[0])){
    const title=text(c.F);if(!title)continue;
    const service=oneOf(c.C,SERVICES);if(!service)throw new Error(`Row ${n}: unknown service "${text(c.C)}".`);
    const item={service,title,drawing_type:pick(c.D,TYPES,'drawing type',n)??'Shop Drawing',area:pick(c.E,AREAS,'area',n),lod_model:pick(c.G,LODS,'LOD model',n),
      ref_drawing_no:text(c.H),ref_rev:text(c.I),received_date:date(c.J),transmittal_in:text(c.K),
      lod_convert:pick(c.L,LODS,'convert to LOD',n),lod_submitted:date(c.M),lod_target:date(c.N),lod_status:pick(c.O,REVIEW,'LOD status',n),
      our_drawing_no:text(c.P),target_submission:date(c.Q)};
    REV_COLUMNS.forEach(([s,t,r,st],i)=>Object.assign(item,{[`r${i}_submitted`]:date(c[s]),[`r${i}_transmittal`]:text(c[t]),[`r${i}_returned`]:date(c[r]),[`r${i}_status`]:pick(c[st],REVIEW,`R${i} status`,n)}));
    Object.assign(item,{issued_date:date(c.AL),hard_copies:int(c.AM),asbuilt_rev:text(c.AN),asbuilt_date:date(c.AO),asbuilt_status:pick(c.AP,ASBUILT,'as-built status',n),remarks:text(c.AQ)});
    items.push(item);
  }
  await saveItems({table:'tracker_drawing_items',label:'drawings',items,warnings,project,replace,dryRun,
    summary:SERVICES.map(s=>`${s} ${items.filter(i=>i.service===s).length}`).filter(x=>!x.endsWith(' 0')).join(', ')});
}catch(error){console.error(error.message);process.exitCode=1;}

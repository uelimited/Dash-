import {createHash} from "node:crypto";
import ExcelJS from "exceljs";
import yauzl from "yauzl";
import {inRegister, STAGES, TDS, type Project, type Row, type TrackerWorkbookLayout} from "@/lib/project";
import {TRACKER_COLUMNS} from "@/lib/tracker";
import {RowEditError} from "@/lib/row-edits";

export const maxUploadBytes=5*1024*1024;
const maxExpandedBytes=40*1024*1024;
const maxRows=3000;
const importKeys=new Set(["trade","tdsNo","workflow","revision","tds","submitted","submissionDue","due","reply","tdsNotes","url","owner"]);
const importColumns=[
  {key:"name",label:"Material / package",kind:undefined},
  {key:"qty",label:"Quantity",kind:"number"},
  {key:"unit",label:"Unit",kind:undefined},
  {key:"trackerTenderMakes",label:"Tender Makes",kind:undefined},
  {key:"trackerPriority",label:"Priority",kind:undefined},
  {key:"trackerLeadTimeDays",label:"Lead Time (Days)",kind:"number"},
  {key:"trackerInstallationPriority",label:"Installation Priority",kind:undefined},
  ...TRACKER_COLUMNS.tds.filter(column=>importKeys.has(column.key)),
];
const normalize=(value:unknown)=>String(value??"").normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu,"");
const headerAliases:Record<string,string[]>={
  trackerLeadTimeDays:["Total Lead Time (Days)","Lead Time Days","Lead Time"],
  trackerInstallationPriority:["Instulation Priority","Install Priority"],
  id:["Material ID"], name:["Material","Material name","Package","Description","Item description","Material description","Item","Item name","Material / equipment","TDS description"],
  trade:["Service","Discipline"], tdsNo:["TDS No","TDS Number","Document No","Document Number","Submittal number"],
  tds:["Status","Latest status","TDS status"], workflow:["Review ID","Workflow number"], tdsNotes:["Remarks","TDS remarks"],
  submissionDue:["Target Date","Planned submission date"], submitted:["Submission date","Submitted on","TDS actual submission","Latest Submission Date","Latest Submittion Date"], reply:["Reply date","Approval date","Comments date"],
};
const headers=new Map(Object.entries(headerAliases).flatMap(([key,labels])=>labels.map(label=>[normalize(label),key] as const)));
for(const column of importColumns)headers.set(normalize(column.label),column.key);
const statusAliases:Record<string,string>={
  code01:"Approved",code02:"Approved with comments",code03:"Revise & resubmit",code04:"Rejected",
  conditionallyapprovedwithcomments:"Approved with comments",commentsawaited:"Under review",notsubmitted:"Not started",
  reviseandresubmit:"Revise & resubmit",
};
const tradeAliases:Record<string,string>={fps:"Firefighting",fava:"ELV",phe:"Plumbing",ele:"Electrical",elec:"Electrical",ff:"Firefighting",ibms:"BMS"};

import type {RegisterSection} from "@/lib/register-schema";

export type FieldChange={section?:"workbook"|"procurement";key:string;label:string;before:string|null;after:string|number;manual?:boolean};
export type WorkbookTracker=RegisterSection|"wms";
export type ImportRow={tracker?:WorkbookTracker;sheet?:string;line:number;id:string;name:string;isNew?:boolean;addToTds?:boolean;addToProcurement?:boolean;changes:FieldChange[]};
export type Issue={tracker?:WorkbookTracker;sheet?:string;line:number;message:string};
export type TdsPreview={trackers?:{section:WorkbookTracker;sheet:string;unchanged:number}[];rows:ImportRow[];issues:Issue[];unchanged:number};
export type TdsImportEntry={id:string;filename:string;email:string;importedAt:string;updated:number;added?:number;issues:number};

async function checkArchive(bytes:Buffer){
  await new Promise<void>((resolve,reject)=>{
    yauzl.fromBuffer(bytes,{lazyEntries:true,validateEntrySizes:true},(error,zip)=>{
      if(error||!zip){reject(error);return;}
      let size=0;
      let entries=0;
      const names=new Set<string>();
      zip.once("error",reject);
      zip.once("end",resolve);
      zip.readEntry();
      zip.on("entry",entry=>{
        size+=entry.uncompressedSize;
        if(++entries>600||size>maxExpandedBytes||names.has(entry.fileName)){
          zip.close();reject(new Error("Invalid XLSX archive"));return;
        }
        names.add(entry.fileName);
        if(entry.fileName.endsWith("/")){zip.readEntry();return;}
        zip.openReadStream(entry,(error,stream)=>{
          if(error||!stream){zip.close();reject(error);return;}
          stream.once("error",error=>{zip.close();reject(error);});
          stream.once("end",()=>zip.readEntry());
          stream.resume();
        });
      });
    });
  });
}

type SheetRow={line:number;id:string;fields:Record<string,string>;cells:Record<string,string|number>;procurement:Record<string,string>;errors:string[]};

const procurementHeaders:Record<string,string>={
  procurementstage:"stage",postatus:"release",poissued:"release",poloirelease:"release",
  pono:"po",ponumber:"po",purchaseorderno:"po",loino:"loi",loinumber:"loi",
  orderdate:"orderDate",poreleaseddate:"orderDate",podate:"orderDate",
};
function scalar(cell:ExcelJS.Cell):string|number|undefined{
  let raw=cell.value;
  if(raw&&typeof raw==="object"&&("formula" in raw||"sharedFormula" in raw))raw=raw.result??null;
  if(raw&&typeof raw==="object"&&"richText" in raw)raw=raw.richText.map(part=>part.text).join("");
  if(raw&&typeof raw==="object"&&"hyperlink" in raw)raw=raw.hyperlink;
  if(raw instanceof Date)return Number.isFinite(raw.getTime())?raw.toISOString().slice(0,10):undefined;
  if(raw&&typeof raw==="object"&&"error" in raw)return raw.error;
  if(typeof raw==="number"&&Number.isFinite(raw))return raw;
  if(typeof raw==="boolean")return String(raw);
  if(typeof raw==="string"&&raw.trim())return raw.trim().slice(0,10000);
  return undefined;
}
function normalizedDate(raw:string){
  const parts=/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/.exec(raw);
  const value=parts?parts[3]+"-"+parts[2].padStart(2,"0")+"-"+parts[1].padStart(2,"0"):raw;
  return /^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value?value:undefined;
}

function procurementValues(raw:Record<string,string>){
  const values:Record<string,string>={};
  for(const key of ["po","loi"])if(raw[key]&&!/^(?:-|n\/?a|nil|pending|#.+)$/i.test(raw[key]))values[key]=raw[key];
  const direct=STAGES.find(stage=>normalize(stage)===normalize(raw.stage));
  const released=["complete","released","yes","issued"].includes(normalize(raw.release));
  if(direct)values.stage=direct;
  else if(values.po)values.stage="PO sent";
  else if(values.loi)values.stage="LOI sent";
  else if(released)values.stage="PO sent";
  const date=raw.orderDate&&normalizedDate(raw.orderDate);
  if(date)values.orderDate=date;
  return values;
}
export async function loadTrackerWorkbook(bytes:Buffer){
  const workbook=new ExcelJS.Workbook();
  try{
    await checkArchive(bytes);
    await workbook.xlsx.load(Uint8Array.from(bytes).buffer);
  }catch{
    throw new RowEditError("The file could not be opened. Upload a valid .xlsx workbook.");
  }
  return workbook;
}
export function isTdsSheet(name:string) {
  const key=normalize(name);
  return key==="mas"||/^(?:unique)?tds(?:(?:tracker|register|log|status).*)?$/.test(key)||key.includes("technicalsubmittal");
}
export async function readTdsExcel(bytes:Buffer){
  return readTdsSheets((await loadTrackerWorkbook(bytes)).worksheets.filter(sheet=>sheet.state==="visible"));
}
export function readTdsSheets(source:ExcelJS.Worksheet[]):{sheetName:string;rows:SheetRow[];layout:TrackerWorkbookLayout}{
  const sheets=[...source].sort((a,b)=>{
    const rank=(name:string)=>normalize(name)==="tds"?0:isTdsSheet(name)?1:2;
    return rank(a.name)-rank(b.name);
  });
  const candidates=sheets.flatMap(sheet=>{
    for(let line=1;line<=Math.min(sheet.rowCount,12);line++){
      const columns=new Map<string,number>();
      const duplicates:string[]=[];
      const labels=new Set<string>();
      sheet.getRow(line).eachCell(cell=>{
        if(cell.type!==ExcelJS.ValueType.Merge)labels.add(normalize(cell.text));
      });
      sheet.getRow(line).eachCell((cell,index)=>{
        if(cell.type===ExcelJS.ValueType.Merge||cell.value==null)return;
        const label=normalize(cell.text);
        if(label==="status"&&(normalize(sheet.name)==="mas"||["lateststatus","approvalstatus","tdsstatus"].some(status=>labels.has(status))))return;
        const band=line>1?sheet.getRow(line-1).getCell(index):undefined;
        if(band&&/^r\d+$/.test(normalize(band.master.text)))return;
        const key=headers.get(label);
        if(!key)return;
        if(columns.has(key))duplicates.push(cell.text);
        else columns.set(key,index);
      });
      if((columns.has("id")||columns.has("name"))&&(columns.has("tds")||columns.has("tdsNo")||columns.has("workflow")||isTdsSheet(sheet.name)&&columns.size>=2))return [{sheet,line,columns,duplicates}];
    }
    return [];
  });
  const target=candidates[0];
  if(!target)throw new RowEditError("No TDS headers found. Include a material name or Material ID, plus a TDS column such as Approval status.");
  if(candidates.length>1&&!isTdsSheet(target.sheet.name)){
    throw new RowEditError("More than one worksheet looks like a tracker. Name the worksheet you want to import TDS.");
  }
  const {sheet,line:headerLine,columns,duplicates}=target;
  if(duplicates.length)throw new RowEditError("Duplicate columns: "+duplicates.join(", "));
  if(sheet.columnCount>100)throw new RowEditError("Use a TDS worksheet with at most 100 columns.");
  const idColumn=columns.get("id");
  const exportedLayout=headerLine===2&&sheet.getCell("A1").text==="Dash Workbook Columns";
  const usedKeys=new Map<string,number>();
  const materialColumn=columns.get("name");
  const layout:TrackerWorkbookLayout={materialLabel:materialColumn?sheet.getRow(headerLine).getCell(materialColumn).text.trim():"Material / package",columns:[]};
  const originalColumns:{index:number;key:string;procKey?:string}[]=[];
  sheet.getRow(headerLine).eachCell((cell,index)=>{
    if([materialColumn,idColumn].includes(index)||cell.type===ExcelJS.ValueType.Merge||cell.value==null)return;
    const label=String(scalar(cell)??"").slice(0,180);
    if(!label||label==="#"||["sno","srno","serialno"].includes(normalize(label)))return;
    const bands:string[]=[];
    for(let line=Math.max(1,headerLine-2);line<headerLine;line++){
      const band=sheet.getRow(line).getCell(index);
      if(!band.isMerged&&!exportedLayout)continue;
      const title=scalar(band.isMerged?band.master:band);
      if(typeof title==="string"&&(exportedLayout||title!==label)&&!bands.includes(title))bands.push(exportedLayout?title:title.slice(0,90));
    }
    const group=(exportedLayout?bands[0]:bands.join(" / "))||"Workbook";
    const flatHeader=normalize(label);
    const stem=createHash("sha256").update(JSON.stringify([group,label])).digest("hex").slice(0,16);
    const occurrence=(usedKeys.get(stem)??0)+1;
    usedKeys.set(stem,occurrence);
    const key="xlsx:"+stem+":"+occurrence;
    const procKey=procurementHeaders[flatHeader];
    const procurement=!!procKey||/procurement|purchase order/i.test(group)||
      /^(rfq|comparison|finalcomparision|finalcomparison|vendor|supplier|leadtime|leadtimedays|deliverydate|delivery|quantity|qty|unit|budget)$/.test(flatHeader);
    const canonical=columns.get(headers.get(flatHeader)??"")===index?headers.get(flatHeader):undefined;
    const field=canonical??(procKey==="release"?undefined:procKey);
    layout.columns.push({key,label,group,procurement,...(field?{field}:{})});
    originalColumns.push({index,key,procKey});
  });


  const rows:SheetRow[]=[];
  sheet.eachRow((row,line)=>{
    if(line<=headerLine)return;
    if(materialColumn&&row.getCell(materialColumn).type===ExcelJS.ValueType.Merge)return;
    const rawId=idColumn?row.getCell(idColumn).value:null;
    const id=typeof rawId==="string"||typeof rawId==="number"?String(rawId).trim():"";
    // MAS includes summary totals below the material register.
    if(normalize(sheet.name)==="mas"&&columns.has("tdsNo")&&!row.getCell(columns.get("tdsNo")!).text.trim().startsWith("UEL-"))return;
    const fields:Record<string,string>={};
    const cells:Record<string,string|number>={};
    const rawProcurement:Record<string,string>={};
    for(const column of originalColumns){
      const value=scalar(row.getCell(column.index));
      if(value===undefined)continue;
      cells[column.key]=value;
      if(column.procKey)rawProcurement[column.procKey]=String(value);
    }
    const errors:string[]=[];
    for(const column of importColumns){
      const index=columns.get(column.key);
      if(!index)continue;
      const cell=row.getCell(index);
      let raw=cell.value;
      if(raw&&typeof raw==="object"&&("formula" in raw||"sharedFormula" in raw))raw=raw.result??null;
      if(raw&&typeof raw==="object"&&"richText" in raw)raw=cell.text;
      if(raw&&typeof raw==="object"&&"hyperlink" in raw&&column.key==="url")raw=raw.hyperlink;
      if(raw==null||raw==="")continue;
      if(typeof raw==="object"&&!(raw instanceof Date)){
        errors.push(column.label+" must contain a plain value.");continue;
      }
      if(raw instanceof Date&&!Number.isFinite(raw.getTime())){errors.push(column.label+" has an invalid date.");continue;}
      let value=(raw instanceof Date?raw.toISOString().slice(0,10):String(raw)).trim();
      if(column.kind==="date"){
        const parts=/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/.exec(value);
        if(parts)value=parts[3]+"-"+parts[2].padStart(2,"0")+"-"+parts[1].padStart(2,"0");
      }
      if(column.key==="tds")value=statusAliases[normalize(value)]??TDS.find(status=>normalize(status)===normalize(value))??value;
      if(!value)continue;
      if(value.length>10000)errors.push(column.label+" is too long.");
      else if(column.kind==="date"&&(!/^\d{4}-\d{2}-\d{2}$/.test(value)||!Number.isFinite(Date.parse(value))||new Date(value).toISOString().slice(0,10)!==value))errors.push(column.label+" must be an Excel date or YYYY-MM-DD.");
      else if(column.key==="tds"&&!TDS.includes(value))errors.push("Unknown approval status: "+value);
      else if(column.key==="url"&&!/^https?:\/\//i.test(value))errors.push("The document link must use http or https.");
      else fields[column.key]=value;
    }
    if(id||fields.name||!materialColumn&&Object.keys(fields).length)rows.push({line,id,fields,cells,procurement:procurementValues(rawProcurement),errors});
  });
  if(rows.length>maxRows)throw new RowEditError("Use at most 3,000 material rows.");
  if(!rows.length)throw new RowEditError("The worksheet contains no material rows.");
  return {sheetName:sheet.name,rows,layout};
}

export function importMaterialId(projectId:string,trade:string,name:string){
  return "TDS-"+createHash("sha256").update(JSON.stringify([projectId,trade,normalize(name)])).digest("hex").slice(0,32);
}
export function importTrade(project:Project,value:string){
  return project.trades.find(trade=>normalize(trade)===normalize(value)||normalize(trade)===normalize(tradeAliases[normalize(value)]));
}
export {normalize,scalar,normalizedDate,procurementValues,statusAliases};

export function previewTdsImport(project:Project,source:SheetRow[],layout?:TrackerWorkbookLayout,linkProcurement=true):TdsPreview{
  const preview:TdsPreview={rows:[],issues:[],unchanged:0};
  const items=new Map(project.items.map(row=>[row.id,row]));
  const unique=new Map<string,SheetRow>();
  for(const row of source){
    const key=JSON.stringify([row.id,row.fields,row.cells,row.procurement,row.errors]);
    if(!unique.has(key))unique.set(key,row);
  }
  source=[...unique.values()];
  const occurrences=new Map<string,number>();
  for(const row of source)if(row.id)occurrences.set(row.id,(occurrences.get(row.id)??0)+1);
  const same=(left:unknown,right:unknown)=>normalize(left)===normalize(right);
  const refKey=(trade:string,value:unknown)=>normalize(trade)+":"+normalize(value);
  const references=new Set(project.items.filter(row=>row.tdsNo).map(row=>refKey(row.trade,row.tdsNo)));
  const proposed=new Map<string,ImportRow[]>();
  const workbookColumns=new Map((layout?.columns??[]).map(column=>[column.key,column]));
  const allowedTrades=new Map(project.trades.map(trade=>[normalize(trade),trade]));

  for(const {id,line,fields,cells,procurement,errors} of source){
    const issue=(message:string)=>preview.issues.push({line,message});
    if(id&&(occurrences.get(id)??0)>1){issue("Duplicate Material ID in Excel: "+id);continue;}
    if(errors.length){issue(errors.join(" "));continue;}
    const name=fields.name;
    const explicitTrade=fields.trade;
    const trade=explicitTrade?(allowedTrades.get(normalize(explicitTrade))??allowedTrades.get(normalize(tradeAliases[normalize(explicitTrade)]))):undefined;
    if(explicitTrade&&!trade){issue("Unknown trade: "+explicitTrade);continue;}
    const candidates=project.items.filter(row=>!trade||same(row.trade,trade));
    const ref=fields.tdsNo;
    const refs=ref?candidates.filter(row=>same(row.tdsNo,ref)):[];
    const names=name?candidates.filter(row=>same(row.name,name)):[];
    let existing:Row|undefined=items.get(id);
    if(existing){
      if((trade&&!same(trade,existing.trade))||(refs.length&&!refs.some(row=>row.id===existing?.id))){
        issue("Material ID conflicts with the trade or submittal number. Check the row before importing.");continue;
      }
    }else if(refs.length===1){
      if(names.length&&!names.some(row=>row.id===refs[0].id)){
        issue("Material name and submittal number match different rows in Dash.");continue;
      }
      existing=refs[0];
    }else if(refs.length>1){
      const intersection=refs.filter(row=>names.some(item=>item.id===row.id));
      if(intersection.length!==1){issue("Submittal number matches several rows. Use a Material ID or matching name.");continue;}
      existing=intersection[0];
    }else if(names.length===1){
      if(!ref||!names[0].tdsNo||same(ref,names[0].tdsNo))existing=names[0];
    }else if(names.length>1){
      issue("Several Dash rows match this name. Use a Material ID or submittal number.");continue;
    }
    if(!existing&&name&&!ref){
      const words=(value:string)=>value.normalize("NFKC").toLowerCase().match(/[\p{L}\p{N}]+/gu)??[];
      const sorted=(value:string)=>words(value).sort().join(" ");
      const similar=candidates.find(row=>sorted(String(row.name))===sorted(name));
      if(similar){issue("Possible match: "+similar.name+". Use its Material ID to confirm.");continue;}
    }

    const rowTrade=existing?.trade??trade??(project.trades.length===1?project.trades[0]:undefined);
    if(!existing&&(!name||!normalize(name)||!rowTrade)){
      issue("New materials need a material name and a project trade.");continue;
    }
    if(name&&name.length>250){issue("Material name must be 250 characters or fewer.");continue;}
    const values={...fields};
    delete values.trade;
    if(!existing){
      values.trade=rowTrade!;
      values.tds??="Not started";
      values.revision??="R0";
    }
    const changes:FieldChange[]=[];
    for(const [key,after] of Object.entries(values)){
      if(existing&&String(existing[key]??"").trim()===after)continue;
      if(existing&&key==="name"&&same(existing.name,after))continue;
      if(existing&&key==="unit"&&String(existing.unit??"").trim().toLowerCase()===after.toLowerCase())continue;
      const label=importColumns.find(column=>column.key===key)!.label;

      if(key==="tdsNo"&&references.has(refKey(rowTrade!,after))&&(!existing||!same(existing.tdsNo,after))){
        issue("Submittal number is already in use for this trade.");continue;
      }
      const value=key==="qty"||key==="trackerLeadTimeDays"?Number(after.replace(/,/g,"")):key==="trackerPriority"?after.toUpperCase():after;
      // Keep nonnumeric quantities in the original workbook columns.
      if((key==="qty"||key==="trackerLeadTimeDays")&&(!Number.isFinite(value)||Number(value)<0))continue;
      if(key==="trackerPriority"&&!["A","B","C"].includes(String(value)))continue;
      changes.push({key,label,before:existing?.[key]==null?null:String(existing[key]),after:value,manual:!!existing?.manualFields?.[key]});
    }
    for(const [key,after] of Object.entries(cells)){
      const before=existing?.workbookCells?.[key];
      if(before===after)continue;
      const column=workbookColumns.get(key);
      if(column)changes.push({section:"workbook",key,label:column.group==="Workbook"?column.label:column.group+" / "+column.label,before:before==null?null:String(before),after});
    }
    for(const [key,after] of Object.entries(linkProcurement?procurement:{})){
      if(existing?.stage==="Delivered"&&key==="stage"&&after!=="Delivered")continue;
      if(String(existing?.[key]??"").trim()===after)continue;
      const label=TRACKER_COLUMNS.procurement.find(column=>column.key===key)?.label??key;
      changes.push({section:"procurement",key,label:"Procurement · "+label,before:existing?.[key]==null?null:String(existing[key]),after,manual:!!existing?.manualFields?.[key]});
    }
    const addToProcurement=linkProcurement&&!!existing&&!inRegister(existing,"procurement");
    const addToTds=!!existing&&!inRegister(existing,"tds");
    const key=existing?.id??importMaterialId(project.id,rowTrade!,ref||name);
    const proposal={line,id:key,name:existing?.name??name,isNew:!existing,addToTds,addToProcurement,changes};
    const group=proposed.get(key)??[];
    group.push(proposal);
    proposed.set(key,group);
  }

  const referenceCounts=new Map<string,number>();
  const existingId=new Map(project.items.map(row=>[row.id,row]));
  const proposalRef=(row:ImportRow)=>{
    const ref=row.changes.find(change=>change.key==="tdsNo");
    if(!ref)return undefined;
    const trade=existingId.get(row.id)?.trade??row.changes.find(change=>change.key==="trade")?.after;
    return refKey(trade??"",ref.after);
  };
  for(const group of proposed.values())for(const row of group){
    const key=proposalRef(row);
    if(key)referenceCounts.set(key,(referenceCounts.get(key)??0)+1);
  }
  for(const group of proposed.values())for(const row of group){
    const key=proposalRef(row);
    if(group.length>1||(key&&(referenceCounts.get(key)??0)>1)){
      preview.issues.push({line:row.line,message:"Multiple Excel rows refer to the same material or submittal number."});
    }else if(row.changes.length||row.addToTds||row.addToProcurement)preview.rows.push(row);
    else preview.unchanged++;
  }
  return preview;
}

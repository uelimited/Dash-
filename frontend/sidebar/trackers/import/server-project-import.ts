import {createHash} from "node:crypto";
import ExcelJS from "exceljs";
import {fields, type Field} from "@/lib/fields";
import {STAGES,inRegister,type Project,type Row,type TrackerWorkbookLayout} from "@/lib/project";
import {isTdsSheet,loadTrackerWorkbook,readTdsSheets,previewTdsImport,normalize,scalar,normalizedDate,procurementValues,statusAliases,importMaterialId,importTrade,type FieldChange,type ImportRow,type TdsPreview,type WorkbookTracker} from "./server-tds-import";
import {emptyWms,WMS_FIELDS,WMS_LEGACY_STATUSES} from "@/sidebar/trackers/wms/schema";
import {validateFlat,FlatValidationError,type FlatValues} from "@/sidebar/trackers/shared/flat";
import {RowEditError} from "@/lib/row-edits";

type Section="procurement"|"design";
type SheetHeader={sheet:ExcelJS.Worksheet;section:Section;line:number;columns:Map<string,number>;definitions:Map<string,Field>};
const common={
  trade:["Discipline","Descipline","Service"], name:["Description","Title"], id:["Record ID"],
};
const aliases:Record<Section,Record<string,string[]>>={
  procurement:{...common,id:["Material ID"],name:["Material","Material name","Material description","Package","Material / package","Item","Description"],tdsNo:["TDS Number","TDS No.","Submittal no.","Submittal number","Document No."],trackerTenderMakes:["Tender Makes"],trackerPriority:["Priority"],trackerInstallationPriority:["Installation Priority","Instulation Priority"],trackerLeadTimeDays:["Lead Time (Days)","Total Lead Time (Days)","Lead Time"],release:["PO status","PO / LOI release","PO issued"],stage:["Stage","Procurement status","Current Stage"],po:["PO no.","PO number","Purchase order no."],loi:["LOI no.","LOI number"],orderDate:["PO placed date","PO date","PO release date","PO / LOI Date"],vendor:["Vendor name","Supplier","Supplier name"],make:["Approved make","Final make"],qty:["BOQ qty","MTO qty","Quantity","Required qty."],unit:["Units","UOM"],delivered:["Received qty","Delivered qty.","Received qty till date"],group:["Category","Fix stage"],delivery:["End date","Delivery date","Expected delivery date"],procurementNotes:["Remarks","Notes"],budget:["Budget"],quote:["Latest quote"],commitment:["Order value","PO value"]},
  design:{...common,id:["Design ID","Drawing ID"],name:["Drawing title","Drawing name","Drawing description","Document title","Model title","Drawing / model title","Description","Title"],drawingNo:["Drawing no.","Dwg. no.","Drawing number","Document number","Document no.","Drawing / document number","Our Drawing No.","Ref. Drawing No."],revision:["Rev","Revision no.","Latest Rev"],submitted:["Actual submission date","Submission date"],due:["Planned submission date","Target submission date","Due date"],status:["Latest status","Approval status","Drawing status"],kind:["Type","Drawing type"],notes:["Remark","Comments"],clashes:["Clashes"]},
};
function sheetKind(name:string):Section|undefined{
  const key=normalize(name);
  if(/summary|counter|backup|dashboard|photo|progresssummary/.test(key))return;
  if(/procurement/.test(key)||/^purchase(?:orders?|tracker|register)$/.test(key))return "procurement";
  if(/^(?:unique)?(?:shopdrawing|design|drawing|bim).*(?:tracker|register|log|schedule|list)/.test(key)||/^(?:design|drawings?|shopdrawings?|bim|designandbim)$/.test(key))return "design";
}
function headersFor(sheet:ExcelJS.Worksheet,section:Section,project:Project):SheetHeader|undefined{
  const definitions=new Map(fields(section,project).map(field=>[field.key,field]));
  if(section==="procurement"){
    for(const [key,label,type] of [
      ["trackerTenderMakes","Tender Makes","text"],
      ["trackerPriority","Priority","select"],
      ["trackerInstallationPriority","Installation Priority","text"],
      ["trackerLeadTimeDays","Lead Time (Days)","number"],
    ]){
      definitions.set(key,{key,label,type,...(key==="trackerPriority"?{options:["A","B","C"]}:{})});
    }
  }
  const lookup=new Map(Object.entries(aliases[section]).flatMap(([key,labels])=>labels.map(label=>[normalize(label),key] as const)));
  for(const field of definitions.values())lookup.set(normalize(field.label),field.key);
  let best:SheetHeader|undefined;
  for(let line=1;line<=Math.min(sheet.rowCount,16);line++){
    const columns=new Map<string,number>();
    sheet.getRow(line).eachCell((cell,index)=>{
      const display=scalar(cell);
      if(display===undefined)return;
      const key=lookup.get(normalize(display));
      if(key&&!columns.has(key))columns.set(key,index);
    });
    const signature=section==="design"?["drawingNo","status","revision"]:["stage","release","po","loi","vendor","delivery","delivered"];
    if((columns.has("name")||columns.has("id"))&&signature.some(key=>columns.has(key))&&(!best||columns.size>best.columns.size))best={sheet,section,line,columns,definitions};
  }
  return best;
}

function readWorkbookColumns(sheet:ExcelJS.Worksheet,heading:number,section:WorkbookTracker,layout:TrackerWorkbookLayout,columns:Map<string,number>,definitions:Map<string,Field>){
  const rawColumns:{index:number;key:string;label:string}[]=[];
  if(layout){
    const occurrences=new Map<string,number>();
    sheet.getRow(heading).eachCell((cell,index)=>{
      if(index===columns.get("name")||index===columns.get("id")||cell.type===ExcelJS.ValueType.Merge)return;
      const label=String(scalar(cell)??"").slice(0,180);
      if(!label||label==="#"||["sno","srno","serialno"].includes(normalize(label)))return;
      const band=heading>1?sheet.getRow(heading-1).getCell(index):undefined;
      const group=band?.isMerged?String(scalar(band.master)??"Workbook").slice(0,90):"Workbook";
      const stem=createHash("sha256").update(JSON.stringify([group,label])).digest("hex").slice(0,16);
      const occurrence=(occurrences.get(stem)??0)+1;
      occurrences.set(stem,occurrence);
      const key="xlsx:"+section+":"+stem+":"+occurrence;
      const field=[...columns].find(([field,column])=>column===index&&definitions.has(field))?.[0];
      layout.columns.push({key,label,group,procurement:section==="procurement",...(field?{field}:{})});
      rawColumns.push({index,key,label});
    });
  }
  return rawColumns;
}

function workbookChanges(row:ExcelJS.Row,existing:Row|undefined,columns:ReturnType<typeof readWorkbookColumns>):FieldChange[]{
  return columns.flatMap(column=>{
    const after=scalar(row.getCell(column.index));
    const before=existing?.workbookCells?.[column.key];
    return after!==undefined&&after!==before?[{section:"workbook",key:column.key,label:column.label,before:before==null?null:String(before),after}]:[];
  });
}

function previewAdditional(project:Project,header:SheetHeader,layout?:TrackerWorkbookLayout):TdsPreview{
  const {sheet,section,line:heading,columns,definitions}=header;
  const preview:TdsPreview={rows:[],issues:[],unchanged:0};
  const records=section==="design"?project.design:project.items;
  const reference=section==="design"?"drawingNo":"tdsNo";
  const proposed=new Map<string,ImportRow>();
  const conflicts=new Set<string>();
  const rawColumns=layout?readWorkbookColumns(sheet,heading,section,layout,columns,definitions):[];
  const same=(a:unknown,b:unknown)=>normalize(a)===normalize(b);
  sheet.eachRow((row,line)=>{
    if(line<=heading)return;
    const issue=(message:string)=>preview.issues.push({line,message});
    const read=(key:string)=>{
      const index=columns.get(key);
      if(!index)return "";
      return String(scalar(row.getCell(index))??"");
    };
    const name=read("name");
    const id=read("id");
    if(!name&&!id)return;
    if(/^(?:grand\s+total|sub\s*total|total)$/i.test(name))return;
    const rawTrade=read("trade");
    const trade=rawTrade?importTrade(project,rawTrade):undefined;
    if(rawTrade&&!trade){issue("Unknown trade: "+rawTrade);return;}
    const ref=read(reference);
    const scoped=records.filter(row=>!trade||row.trade===trade);
    const matchingRefs=ref?scoped.filter(row=>same(row[reference],ref)):[];
    const matchingNames=name?scoped.filter(row=>same(row.name,name)):[];
    const byId=id?records.find(row=>row.id===id):undefined;
    const byRef=matchingRefs.length===1?matchingRefs[0]:undefined;
    const byName=matchingNames.length===1?matchingNames[0]:undefined;
    if((byId&&trade&&byId.trade!==trade)||(byRef&&byId&&byRef.id!==byId.id)||(!byId&&byRef&&byName&&byRef.id!==byName.id)){
      issue("The ID, document number or name matches different Dash records.");return;
    }
    if(!byId&&!byRef&&(matchingRefs.length>1||matchingNames.length>1)){
      issue("Multiple records match. Supply the Dash record ID.");return;
    }
    const nameMatch=byName&&(!ref||!byName[reference]||same(ref,byName[reference]))?byName:undefined;
    const existing=byId??byRef??nameMatch;
    const resolvedTrade=existing?.trade??trade??(project.trades.length===1?project.trades[0]:undefined);
    if(!existing&&(!normalize(name)||!resolvedTrade)){issue("New rows need a name and a project trade.");return;}
    if(name.length>250){issue("Names must be 250 characters or fewer.");return;}
    const key=existing?.id??(section==="procurement"?importMaterialId(project.id,resolvedTrade!,ref||name):
      "DWG-"+createHash("sha256").update(JSON.stringify([project.id,resolvedTrade,normalize(ref||name)])).digest("hex").slice(0,32));
    const values:Record<string,string|number>={};
    for(const [field,definition] of definitions){
      if(field==="trade"||field==="name")continue;
      const raw=read(field);
      if(!raw||/^(?:-|n\/?a|nil|#(?:REF!|VALUE!|N\/A))$/i.test(raw))continue;
      if(field==="stage"||field==="po"||field==="loi"||field==="orderDate")continue;
      if(definition.type==="number"){
        const number=Number(raw.replace(/[₹,\s]/g,""));
        if(Number.isFinite(number)&&number>=0)values[field]=number;
        continue;
      }
      if(definition.type==="date"){
        const date=normalizedDate(raw);
        if(date)values[field]=date;
        continue;
      }
      const aliases:Record<string,string>={initialfix:"First fix",lastfix:"Final fix",longlead:"Equipment"};
      const value=field==="status"?statusAliases[normalize(raw)]??raw:field==="group"?aliases[normalize(raw)]??raw:raw;
      const canonical=definition.options?.find(option=>same(option,value));
      if(definition.type==="select"&&!canonical&&field!=="unit"){
        if(["status","kind"].includes(field))issue("Unrecognized "+definition.label+": "+raw);
        continue;
      }
      if(definition.type==="url"&&!/^https?:\/\//i.test(value))continue;
      values[field]=canonical??value;
    }
    if(section==="procurement"){
      const source=procurementValues({stage:read("stage"),release:read("release"),po:read("po"),loi:read("loi"),orderDate:read("orderDate")});
      const rawStage=read("stage")||read("release");
      if(!source.stage&&["pending","notstarted","notreleased","releasepending","poreleasepending"].includes(normalize(rawStage))&&(!existing?.stage||["Not started","Not recorded"].includes(existing.stage)))source.stage="Not started";
      if(!source.stage&&STAGES.includes(rawStage))source.stage=rawStage;
      if(existing?.stage==="Delivered"&&source.stage!=="Delivered")delete source.stage;
      Object.assign(values,source);
    }
    if(!existing){
      values.name=name; values.trade=resolvedTrade!;
      if(section==="design"){
        values.status??="Not started"; values.kind??="Shop drawing";
      }else values.stage??="Not started";
    }else if(name&&!same(name,existing.name))values.name=name;
    const changes:FieldChange[]=Object.entries(values).filter(([field,value])=>field==="unit"?String(existing?.unit??"").trim().toLowerCase()!==String(value).trim().toLowerCase():existing?.[field]!==value).map(([field,after])=>({
      key:field,label:definitions.get(field)?.label??field,before:existing?.[field]==null?null:String(existing[field]),after,manual:!!existing?.manualFields?.[field],
      ...(section==="procurement"?{section:"procurement" as const}:{}),
    }));
    changes.push(...workbookChanges(row,existing,rawColumns));
    const addToProcurement=section==="procurement"&&!!existing&&!inRegister(existing,"procurement");
    const proposal:ImportRow={line,id:key,name:existing?.name??name,isNew:!existing,addToProcurement,changes};
    const earlier=proposed.get(key);
    if(earlier){
      if(JSON.stringify(earlier.changes)===JSON.stringify(changes))return;
      if(!conflicts.has(key))preview.issues.push({line:earlier.line,message:"Conflicting rows for "+proposal.name+"."});
      conflicts.add(key);issue("Conflicting rows for "+proposal.name+".");return;
    }
    proposed.set(key,proposal);
  });
  for(const row of proposed.values()){
    if(conflicts.has(row.id))continue;
    preview.rows.push(row);
  }
  return preview;
}

function previewWms(project:Project,sheet:ExcelJS.Worksheet,layout:TrackerWorkbookLayout):TdsPreview{
  const preview:TdsPreview={rows:[],issues:[],unchanged:0};
  const aliases=new Map(WMS_FIELDS.map(field=>[normalize(field.label),field.key]));
  aliases.set("service","discipline");
  aliases.set("actualsubmissiondate","submissionDate");
  aliases.set("methodstatement","title");
  aliases.set("documentnumber","documentNo");
  let heading=0;
  let columns=new Map<string,number>();
  for(let line=1;line<=Math.min(sheet.rowCount,16);line++){
    const found=new Map<string,number>();
    sheet.getRow(line).eachCell((cell,index)=>{
      const key=aliases.get(normalize(scalar(cell)));
      if(key&&!found.has(key))found.set(key,index);
    });
    if(found.has("title")&&found.has("documentNo")&&found.has("discipline")){
      heading=line;columns=found;break;
    }
  }
  if(!heading||sheet.rowCount>12000||sheet.columnCount>100){
    preview.issues.push({line:0,message:"Could not read WMS headings. Include Discipline, Document No. and Method Statement Title."});
    return preview;
  }
  const rawColumns=readWorkbookColumns(sheet,heading,"wms",layout,columns,new Map());
  const existing=new Map((project.wms??[]).map(row=>[String(row.documentNo??"").trim().toLowerCase(),row]));
  sheet.eachRow((row,line)=>{
    if(line<=heading)return;
    const incoming:FlatValues={};
    try{
      for(const field of WMS_FIELDS){
        const index=columns.get(field.key);
        const raw=index?String(scalar(row.getCell(index))??"").trim():"";
        if(!raw||raw==="–"||raw==="-")continue;
        let value=raw;
        if(field.kind==="date"){
          const date=normalizedDate(raw);
          if(!date)throw new FlatValidationError(field.label+" must be a valid date.");
          value=date;
        }else if(field.kind==="select"){
          const aliased=field.key==="status"?WMS_LEGACY_STATUSES[raw]??raw:raw;
          value=field.options?.find(option=>normalize(option)===normalize(aliased))??aliased;
        }
        incoming[field.key]=value;
      }
      if(!Object.keys(incoming).length)return;
      const key=String(incoming.documentNo??"").trim().toLowerCase();
      if(!key)throw new FlatValidationError("Document No. is required.");
      const previous=existing.get(key);
      const values=validateFlat(WMS_FIELDS,{...emptyWms(),...previous,...incoming},"method statement");
      const id=previous?.id??"WMS-"+createHash("sha256").update(JSON.stringify([project.id,key])).digest("hex").slice(0,32);
      const changes:FieldChange[]=WMS_FIELDS.flatMap(field=>{
        const after=values[field.key];
        const before=previous?.[field.key];
        return (typeof after==="string"||typeof after==="number")&&after!==""&&before!==after
          ? [{key:field.key,label:field.label,before:before==null?null:String(before),after}]
          : [];
      });
      changes.push(...workbookChanges(row,previous,rawColumns));
      preview.rows.push({line,id,name:String(values.title),isNew:!previous,changes});
    }catch(error){
      if(!(error instanceof FlatValidationError))throw error;
      preview.issues.push({line,message:error.message});
    }
  });
  return preview;
}

export async function readProjectWorkbook(bytes:Buffer){
  const workbook=await loadTrackerWorkbook(bytes);
  return workbook.worksheets.filter(sheet=>sheet.state==="visible");
}

export function previewProjectWorkbook(project:Project,sheets:ExcelJS.Worksheet[]){
  const result:TdsPreview&{trackers:NonNullable<TdsPreview["trackers"]>}={rows:[],issues:[],unchanged:0,trackers:[]};
  const layouts={tds:undefined as TrackerWorkbookLayout|undefined,procurement:new Map<string,TrackerWorkbookLayout>(),design:new Map<string,TrackerWorkbookLayout>(),wms:new Map<string,TrackerWorkbookLayout>()};
  function include(section:WorkbookTracker,sheet:string,preview:TdsPreview){
    result.trackers.push({section,sheet,unchanged:preview.unchanged});
    result.rows.push(...preview.rows.map(row=>({...row,tracker:section,sheet})));
    result.issues.push(...preview.issues.map(issue=>({...issue,tracker:section,sheet})));
    result.unchanged+=preview.unchanged;
  }
  const wmsSheets=sheets.filter(sheet=>/^(?:wms|(?:work)?methodstatements?)(?:tracker|register|log|list)?\d*$/.test(normalize(sheet.name)));
  const others=sheets.filter(sheet=>!!sheetKind(sheet.name));
  const tdsSheets=sheets.filter(sheet=>!wmsSheets.includes(sheet)&&!sheetKind(sheet.name)&&!/summary|counter|backup|dashboard|photo|dailysite|dailyreport|methodstatement|manpower|readiness|actionitems/.test(normalize(sheet.name)));
  const namedTds=tdsSheets.filter(sheet=>isTdsSheet(sheet.name));
  if(tdsSheets.length){
    try{
      const tds=readTdsSheets(namedTds.length?namedTds:tdsSheets);
      layouts.tds=tds.layout;
      include("tds",tds.sheetName,previewTdsImport(project,tds.rows,tds.layout,!others.some(sheet=>sheetKind(sheet.name)==="procurement")));
    }catch(error){
      if(!(error instanceof RowEditError))throw error;
      if(namedTds.length||!others.length)include("tds",namedTds[0]?.name??"TDS",{rows:[],unchanged:0,issues:[{line:0,message:error.message}]});
    }
  }
  for(const sheet of others){
    const section=sheetKind(sheet.name)!;
    const header=headersFor(sheet,section,project);
    if(!header||sheet.columnCount>100||sheet.rowCount>12000){
      include(section,sheet.name,{rows:[],unchanged:0,issues:[{line:0,message:"Could not read this tracker. Check the headings and use at most 100 columns."}]});
      continue;
    }
    const layout:TrackerWorkbookLayout={materialLabel:header.columns.has("name")?String(scalar(sheet.getRow(header.line).getCell(header.columns.get("name")!))??"Description"):"Description",columns:[]};
    include(section,sheet.name,previewAdditional(project,header,layout));
    if(layout.columns.length)layouts[section].set(sheet.name,layout);
  }
  for(const sheet of wmsSheets){
    const layout:TrackerWorkbookLayout={materialLabel:"Method Statement Title",columns:[]};
    include("wms",sheet.name,previewWms(project,sheet,layout));
    if(layout.columns.length)layouts.wms.set(sheet.name,layout);
  }
  if(!result.trackers.length)throw new RowEditError("No TDS, WMS, Procurement or Drawing sheets found.");
  if(result.rows.length>3000)throw new RowEditError("Use a workbook with at most 3,000 proposed rows.");
  const identical=new Set<string>();
  result.rows=result.rows.filter(row=>{
    const signature=JSON.stringify([row.tracker,row.sheet,row.id,row.changes]);
    if(identical.has(signature))return false;
    identical.add(signature);return true;
  });
  const count=new Map<string,number>();
  const key=(row:ImportRow)=>row.tracker+":"+row.id;
  for(const row of result.rows)count.set(key(row),(count.get(key(row))??0)+1);
  result.rows=result.rows.filter(row=>{
    if(count.get(key(row))===1)return true;
    result.issues.push({line:row.line,tracker:row.tracker,sheet:row.sheet,message:"This record also appears on another worksheet in the same tracker."});
    return false;
  });
  const worksheetNames=new Map(sheets.map(sheet=>[sheet.name,sheet]));
  const serialColumns=new Map<string,number>();
  for(const {sheet} of result.trackers){
    const worksheet=worksheetNames.get(sheet);
    if(!worksheet)continue;
    for(let line=1;line<=Math.min(16,worksheet.rowCount)&&!serialColumns.has(sheet);line++){
      worksheet.getRow(line).eachCell((cell,index)=>{
        if(["sno","srno","serialno","serialnumber"].includes(normalize(scalar(cell))))serialColumns.set(sheet,index);
      });
    }
  }
  const registers={tds:project.items,procurement:project.items,design:project.design,wms:project.wms??[]};
  const existing=Object.fromEntries(Object.entries(registers).map(([kind,rows])=>[kind,new Map(rows.map(row=>[row.id,row]))]));
  const positions=new Map<WorkbookTracker,number>();
  result.rows=result.rows.filter(row=>{
    const section=row.tracker!;
    const position=(positions.get(section)??0)+1;
    positions.set(section,position);
    const old=existing[section].get(row.id)?.workbookCells;
    const serialColumn=serialColumns.get(row.sheet!);
    const sheet=worksheetNames.get(row.sheet!);
    const serial=sheet&&serialColumn?scalar(sheet.getRow(row.line).getCell(serialColumn))??position:position;
    for(const [key,label,after] of [
      [`order:${section}`,"Workbook order",position],
      [`serial:${section}`,"S. No.",serial],
    ] as const){
      if(old?.[key]!==after)row.changes.push({section:"workbook",key,label,before:old?.[key]==null?null:String(old[key]),after});
    }
    if(row.changes.length||row.addToTds||row.addToProcurement)return true;
    result.unchanged++;
    const tracker=result.trackers.find(item=>item.section===section&&item.sheet===row.sheet);
    if(tracker)tracker.unchanged++;
    return false;
  });
  return {preview:result,layouts,linkProcurement:!others.some(sheet=>sheetKind(sheet.name)==="procurement")};
}

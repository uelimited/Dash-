import { Project, Row, TDS, STAGES, PROJECT_STATUSES } from "./project";
import { OWNED_FIELDS } from "./register-schema";
export type Field={key:string;label:string;type?:string;options?:string[];optionLabels?:Record<string,string>;required?:boolean;section?:string;max?:number};
const f=(key:string,label:string,type="text",options?:string[],required=false,section="Details",max?:number):Field=>({key,label,type,options,required,section,max});
export const CATEGORIES=["Procurement","One-time setup","Salaries","Guest house","Site running","Allowance","Subcontract","Other"];
export const SITE_AREAS=["Site office","Site store","Labour Hutment"];
export function fields(kind:string,p:Project):Field[]{const fronts=[...new Set(p.fronts.map(r=>r.name))];
 if(kind==="tds"||kind==="procurement"){
   const allowed=OWNED_FIELDS[kind];
   const all=fields("items",p).filter(field=>allowed.includes(field.key));
   const statusKeys=kind==="tds"?["tds","revision","submitted","reply","submissionDue","due","tdsNo","workflow","owner","url"]:["stage","make","vendor","budget","quote","commitment","loi","po","orderDate"];
   const deliveryKeys=["leadWeeks","required","delivery","delivered","cashMonth","cashPlan"];
   const result:Field[]=all.map(field=>({...field,section:statusKeys.includes(field.key)?"Update":deliveryKeys.includes(field.key)?"Delivery":"Material"}));
   result.sort((a,b)=>{const ai=statusKeys.indexOf(a.key),bi=statusKeys.indexOf(b.key);return (ai<0?100:ai)-(bi<0?100:bi);});
   result.push(f(kind==="tds"?"tdsNotes":"procurementNotes","Remarks","textarea",undefined,false,"Update"));
   return result;
 }
 if(kind==="items")return [f("name","Material / package","text",undefined,true,"General"),f("trade","Trade","select",p.trades,true,"General"),f("group","Work stage","select",["First fix","Equipment","Second fix","Final fix","Testing","Unclassified"],true,"General"),f("front","Front / area","text",fronts,false,"General"),f("boq","BOQ reference","text",undefined,false,"General"),f("unit","Unit","select",["Nos","m","m²","kg","Lot","Set"],false,"General"),f("qty","Required quantity","number",undefined,false,"General"),f("make","Selected make","text",undefined,false,"General"),f("vendor","Vendor","text",undefined,false,"General"),f("owner","Owner","text",undefined,false,"General"),f("tdsNo","Submittal number","text",undefined,false,"TDS"),f("workflow","Workflow number","text",undefined,false,"TDS"),f("revision","Revision","text",undefined,true,"TDS"),f("tds","Approval status","select",TDS,true,"TDS"),f("submitted","Submitted on","date",undefined,false,"TDS"),f("submissionDue","Target submission","date",undefined,false,"TDS"),f("due","Target approval","date",undefined,false,"TDS"),f("reply","Reply received","date",undefined,false,"TDS"),f("stage","Procurement stage","select",STAGES,true,"Procurement"),f("budget","Package budget (₹)","number",undefined,false,"Procurement"),f("quote","Latest quote (₹)","number",undefined,false,"Procurement"),f("commitment","LOI / PO value (₹)","number",undefined,false,"Procurement"),f("loi","LOI number","text",undefined,false,"Procurement"),f("po","PO number","text",undefined,false,"Procurement"),f("orderDate","Order date","date",undefined,false,"Procurement"),f("leadWeeks","Lead time (weeks)","number",undefined,false,"Delivery"),f("required","Required at site","date",undefined,false,"Delivery"),f("delivery","Expected delivery","date",undefined,false,"Delivery"),f("delivered","Delivered quantity","number",undefined,false,"Delivery"),f("cashMonth","Planned payment month","month",undefined,false,"Delivery"),f("cashPlan","Planned payment (₹)","number",undefined,false,"Delivery"),f("notes","Remarks","textarea",undefined,false,"General"),f("url","Document link","url",undefined,false,"General")];
 if(kind==="design")return [f("name","Drawing / model title","text",undefined,true),f("drawingNo","Drawing / document number"),f("trade","Trade","select",p.trades,true),f("kind","Document type","select",["BIM model","Shop drawing","Coordinated drawing","As-built","RFI"],true),f("front","Front / area","text",fronts),f("revision","Revision"),f("status","Status","select",["Not started","In progress","Under review","Revise & resubmit","Approved with comments","Approved","Superseded","Rejected"],true),f("submitted","Submitted on","date"),f("due","Target date","date"),f("clashes","Open clashes","number"),f("owner","Owner"),f("url","Document link","url"),f("notes","Remarks","textarea")];
 if(kind==="siteSetup")return [
  f("name","Task","text",undefined,true),f("area","Area","select",SITE_AREAS,true),
  f("status","Status","select",["To do","Done"],true),f("due","Target date","date"),f("notes","Notes","textarea")
 ];
 if(kind==="siteVendors")return [
  f("name","Package or service","text",undefined,true),f("area","Area","select",SITE_AREAS,true),
  f("status","Status","select",["Needed","Finalized"],true),f("vendor","Vendor"),f("contact","Contact"),
  f("due","Target date","date"),f("notes","Notes","textarea")
 ];
 if(kind==="sitePeople"){
  const people=p.sitePeople??[];
  return [
   f("name","Person"),f("role","Role","text",undefined,true),
   {...f("manager","Reports to","select",["",...people.map(person=>person.id)]),
    optionLabels:{"":"No manager",...Object.fromEntries(people.map(person=>[person.id,person.name?`${person.name} · ${person.role}`:person.role]))}},
   f("department","Department"),f("contact","Contact"),f("notes","Notes","textarea")
  ];
 }
 if(kind==="fronts")return [f("name","Front name","text",undefined,true),f("trade","Trade","select",p.trades,true),f("availability","Availability","select",["Available","Partial","Blocked","Not released"],true),f("progress","Actual progress (%)","number",undefined,true,"Details",100),f("planned","Planned progress (%)","number",undefined,true,"Details",100),f("firstFix","First fix (%)","number",undefined,false,"Details",100),f("secondFix","Second fix (%)","number",undefined,false,"Details",100),f("testing","Testing (%)","number",undefined,false,"Details",100),f("start","Planned start","date"),f("finish","Planned finish","date"),f("owner","Owner"),f("notes","Blocker / remarks","textarea")];
 if(kind==="milestones")return [f("name","Milestone","text",undefined,true),f("front","Front / area","text",fronts),f("due","Target date","date",undefined,true),f("status","Status","select",["Planned","In progress","At risk","Delayed","Complete"],true),f("owner","Owner"),f("notes","Remarks","textarea")];
 if(kind==="expenses")return [f("name","Expense","text",undefined,true),f("category","Category","select",CATEGORIES,true),f("date","Payment date","date",undefined,true),f("amount","Amount paid (₹)","number",undefined,true),f("trade","Trade","select",[...p.trades,"Project overhead"],true),f("itemId","Linked material ID","select",["",...p.items.map(r=>r.id)]),f("reference","Voucher / payment reference"),f("notes","Remarks","textarea")];
 if(kind==="bills")return [f("name","Bill / claim","text",undefined,true),f("reference","Bill reference"),f("date","Bill date","date",undefined,true),f("billed","Billed amount (₹)","number",undefined,true),f("certified","Certified amount (₹)","number"),f("received","Amount received (₹)","number"),f("receivedDate","Receipt date","date"),f("due","Payment due","date"),f("notes","Remarks","textarea")];
 if(kind==="recurring")return [f("name","Name","text",undefined,true),f("description","Description"),f("category","Category","select",CATEGORIES.filter(c=>c!=="Procurement"),true),f("amount","Cost per month (₹)","number",undefined,true),f("start","Start","month",undefined,true),f("end","Expected end","month",undefined,true)];
 return [f("name","Project name","text",undefined,true),f("code","Project code","text",undefined,true),f("status","Project status","select",PROJECT_STATUSES),f("type","Project type","select",["Tower","Data centre","Campus","Industrial","Other"],true),f("client","Client"),f("location","Location"),f("start","Start date","date"),f("end","Completion date","date"),f("asOf","Reporting date","date",undefined,true),f("contract","Contract value (₹, excluding GST)","number"),f("gst","GST (%)","number",undefined,false,"Details",100),f("margin","Margin kept (%)","number",undefined,false,"Details",100),f("budget","Project cost budget (₹)","number"),f("retention","Retention (%)","number",undefined,false,"Details",100),f("paymentDays","Payment terms (days)","number"),f("advance","Contract advance (₹)","number"),f("monthlyAllowance","Monthly allowance plan (₹)","number"),f("notes","Contract notes / exclusions","textarea")];
}
export function validate(row:Row, fs:Field[],kind:string):string {for(const f of fs){if(f.required&&(row[f.key]===undefined||row[f.key]===null||row[f.key]===""))return `${f.label} is required.`;if(f.type==="number"&&row[f.key]!==undefined&&(!Number.isFinite(Number(row[f.key]))||Number(row[f.key])<0||(f.max!==undefined&&Number(row[f.key])>f.max)))return `${f.label} must be between 0 and ${f.max??"a valid positive amount"}.`;if(f.type==="url"&&row[f.key]&&!/^https?:\/\//i.test(row[f.key]))return "Use an https:// or http:// document link.";if(f.type==="select"&&row[f.key]&&f.options&&!f.options.includes(row[f.key]))return `${f.label} has an unsupported value.`;}
 for(const f of fs){const value=row[f.key];if(value&&f.type==="date"&&(!/^\d{4}-\d{2}-\d{2}$/.test(value)||!Number.isFinite(Date.parse(value))||new Date(value).toISOString().slice(0,10)!==value))return `${f.label} must be a valid date in YYYY-MM-DD format.`;if(value&&f.type==="month"&&!/^\d{4}-(0[1-9]|1[0-2])$/.test(value))return `${f.label} must use YYYY-MM.`;}
 if(kind==="project"&&(!row.trades?.length))return "Select at least one trade.";
 if(kind==="items"&&Number(row.delivered)>Number(row.qty))return "Delivered quantity cannot exceed the required quantity.";
 if(kind==="items"&&Number(row.cashPlan)>0&&!row.cashMonth)return "Choose the planned payment month.";
 if(kind==="bills"&&Number(row.received)>0&&!row.receivedDate)return "Enter a receipt date for the amount received.";
 if(kind==="project"&&row.start&&row.end&&row.end<row.start)return "Completion date must be after the start date.";
 if(kind==="recurring"&&row.end<row.start)return "The end month must be after the start month.";
 return "";
}
export function defaultRow(kind:string,p:Project):Row {const r:Row={id:crypto.randomUUID()};for(const f of fields(kind,p)){r[f.key]=f.type==="number"?0:f.type==="select"?f.options?.[0]??"":"";}if(kind==="items")Object.assign(r,{id:`MAT-${String(p.items.length+1).padStart(3,"0")}-${Date.now().toString().slice(-4)}`,revision:"R0",revisions:[]});if(kind==="expenses"||kind==="bills")r.date=p.asOf;return r;}

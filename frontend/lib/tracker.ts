import { inRegister, type Project, Row, TDS, STAGES, approved, ordered, hasBudget, hasOrderValue, variance, sum } from "./project";
import { comparableOrder, OVERVIEW_TDS, PIPELINE, pipelineOf, tdsBucket } from "./overview";

export type TrackerSection="tds"|"procurement";
export type ColumnOperator="contains"|"notContains"|"equals"|"notEquals"|"greater"|"less"|"blank"|"notBlank";
export type ColumnCondition={column:string;operator:ColumnOperator;value:string};
export type TrackerFilters={trades:string[];status:string;workStage:string;budget:string;search:string;conditions:ColumnCondition[]};
export const defaultTrackerFilters:TrackerFilters={trades:[],status:"All statuses",workStage:"All work stages",budget:"All budgets",search:"",conditions:[]};
export const WORK_STAGES=["All work stages","First fix","Equipment","Second fix","Final fix","Testing","Unclassified"];
export const BUDGET_FILTERS=["All budgets","With budget & order value","Over budget","Within budget","Budget missing","Order value missing"];

export function filterTracker(rows:Row[],section:TrackerSection,f:TrackerFilters,ignore:{status?:boolean;budget?:boolean}={},columns=trackerFilterColumns(section)) {
  const query=f.search.trim().toLowerCase();
  const selectedTrades=new Set(f.trades);
  const conditions=f.conditions.flatMap(condition=>{
    const column=columns.find(item=>item.key===condition.column);
    return column&&isActiveCondition(condition)?[{...condition,column}]:[];
  });
  return rows.filter(r=> inRegister(r,section)&&
    (!selectedTrades.size||selectedTrades.has(r.trade))&&
    conditions.every(condition=>matchesCondition(trackerValue(r,condition.column.key,condition.column.field),condition.column,condition.operator,condition.value))&&
    (f.workStage==="All work stages"||r.group===f.workStage)&&
    (!query||[...Object.values(r),...Object.values(r.workbookCells??{})].filter(v=>["string","number"].includes(typeof v)).join(" ").toLowerCase().includes(query))&&
    (ignore.status||f.status==="All statuses"||(f.status==="All approvals"?approved(r):f.status==="Ordered"?ordered(r):r[section==="tds"?"tds":"stage"]===f.status))&&
    (section==="tds"||ignore.budget||f.budget==="All budgets"||(f.budget==="Budget missing"?!hasBudget(r):f.budget==="Order value missing"?ordered(r)&&!hasOrderValue(r):comparableOrder(r)&&(f.budget==="With budget & order value"?true:f.budget==="Over budget"?variance(r)<0:variance(r)>=0)))
  );
}

export function overviewTrackerScope(rows: Row[], section: TrackerSection, filters: TrackerFilters) {
  const labels = [
    ...filters.trades,
    filters.status !== defaultTrackerFilters.status ? filters.status : "",
    filters.workStage !== defaultTrackerFilters.workStage ? filters.workStage : "",
    filters.budget !== defaultTrackerFilters.budget ? filters.budget : "",
  ].filter(Boolean);
  if (!labels.length) return undefined;
  const submitted = (row:Row)=>approved(row)||!!row.submitted||["Under review","Revise & resubmit","Rejected"].includes(row.tds);
  const special = section==="tds" && filters.status==="Submitted, not approved" ? (row:Row)=>submitted(row)&&!approved(row)
    : section==="tds" && filters.status==="Not submitted" ? (row:Row)=>!submitted(row)
    : section==="procurement" && filters.status==="Recorded purchase orders" ? (row:Row)=>
      (row.stage==="PO sent"||row.stage==="Delivered")&&(row.po||row.trackerProcurement?.orderType==="PO")&&hasOrderValue(row)
    : undefined;
  const categorize = section === "tds" && OVERVIEW_TDS.includes(filters.status) ? tdsBucket
    : section === "procurement" && PIPELINE.includes(filters.status) ? pipelineOf : undefined;
  const filtered = filterTracker(rows, section, filters, {status: Boolean(categorize||special)});
  return {
    label: labels.join(" · "),
    ids: new Set(filtered.filter(row => special ? special(row) : !categorize || categorize(row) === filters.status).map(row => row.id)),
  };
}

export function trackerSummary(rows:Row[],section:TrackerSection){
  const comparable=rows.filter(comparableOrder),orders=rows.filter(ordered);
  return {total:rows.length,approved:rows.filter(approved).length,ordered:orders.length,
    statuses:(section==="tds"?TDS:STAGES).map(name=>({name,count:rows.filter(r=>r[section==="tds"?"tds":"stage"]===name).length})),
    budget:sum(comparable,"budget"),commitment:sum(comparable,"commitment"),difference:comparable.reduce((n,r)=>n+variance(r),0),
    comparable:comparable.length,over:comparable.filter(r=>variance(r)<0).length,within:comparable.filter(r=>variance(r)>=0).length,
    missing:orders.length-comparable.length,budgetMissing:rows.filter(r=>!hasBudget(r)).length,
    orderValueMissing:orders.filter(r=>!hasOrderValue(r)).length};
}

export type TrackerColumn={key:string;label:string;group:string;width:number;field?:string;kind?:"status"|"date"|"month"|"number"|"money"|"notes"|"link"};
const col=(key:string,label:string,group:string,width=130,kind?:TrackerColumn["kind"]):TrackerColumn=>({key,label,group,width,kind});
export const TRACKER_COLUMNS:Record<TrackerSection,TrackerColumn[]>={
  tds:[
    col("trade","Trade","Status",110),col("tds","Approval status","Status",185,"status"),col("group","Work stage","Status",120),
    col("tdsNo","Submittal no.","Submittal",165),col("revision","Revision","Submittal",90),col("workflow","Workflow no.","Submittal",140),
    col("submitted","Submitted","Dates",130,"date"),col("submissionDue","Target submission","Dates",150,"date"),col("due","Target approval","Dates",140,"date"),col("reply","Reply received","Dates",140,"date"),
    col("front","Front / area","Material",140),col("boq","BOQ ref.","Material",110),col("qty","Quantity","Material",100,"number"),col("unit","Unit","Material",75),
    col("make","Selected make","Material",170),col("vendor","Vendor","Material",190),col("owner","Owner","Material",145),col("stage","Procurement stage","Material",170,"status"),
    col("tdsNotes","Technical remarks","Remarks",340,"notes"),col("notes","General remarks","Remarks",300,"notes"),col("url","Document","Remarks",110,"link"),col("id","Material ID","Remarks",150)
  ],
  procurement:[
    col("trade","Trade","Status",110),col("stage","Procurement stage","Status",175,"status"),col("group","Work stage","Status",120),
    col("budget","Budget (₹)","Commercial",150,"money"),col("quote","Latest quote (₹)","Commercial",155,"money"),col("commitment","LOI / PO value (₹)","Commercial",160,"money"),col("variance","Difference (₹)","Commercial",150,"money"),
    col("make","Selected make","Orders",170),col("vendor","Vendor","Orders",190),col("loi","LOI no.","Orders",140),col("po","PO no.","Orders",140),col("orderDate","Order date","Orders",130,"date"),
    col("front","Front / area","Delivery",140),col("qty","Required qty.","Delivery",110,"number"),col("unit","Unit","Delivery",75),col("delivered","Delivered qty.","Delivery",120,"number"),col("balance","Balance qty.","Delivery",115,"number"),col("required","Required at site","Delivery",145,"date"),col("delivery","Expected delivery","Delivery",150,"date"),col("leadWeeks","Lead time (weeks)","Delivery",145,"number"),
    col("boq","BOQ ref.","References",110),col("tdsNo","Submittal no.","References",165),col("tds","TDS approval","References",185,"status"),col("owner","Owner","References",145),
    col("cashMonth","Payment month","Payment plan",140,"month"),col("cashPlan","Planned payment (₹)","Payment plan",175,"money"),
    col("procurementNotes","Procurement remarks","Remarks",340,"notes"),col("notes","General remarks","Remarks",300,"notes"),col("url","Document","Remarks",110,"link"),col("id","Material ID","Remarks",150)
  ]
};

export function trackerValue(row:Row,key:string,field?:string):unknown {
  if(key.startsWith("xlsx:")){
    if(field&&row.manualFields?.[field])return row[field]??null;
    return row.workbookCells?.[key]??(field?row[field]:null)??null;
  }
  if(key==="variance")return comparableOrder(row)?variance(row):null;
  if(key==="commitment")return ordered(row)&&hasOrderValue(row)?Number(row.commitment):null;
  if(key==="budget")return hasBudget(row)?Number(row.budget):null;
  if(key==="balance")return [row.qty,row.delivered].every(v=>v!==null&&v!==undefined&&v!==""&&Number.isFinite(Number(v)))?Math.max(0,Number(row.qty)-Number(row.delivered)):null;
  return row[key]??null;
}

export function sortTracker(rows:Row[],key:string,ascending:boolean,section:TrackerSection,columns=TRACKER_COLUMNS[section]){
  const column=columns.find(c=>c.key===key);
  const numeric=["money","number"].includes(column?.kind||"");
  return [...rows].sort((a,b)=>{
    const x=trackerValue(a,key,column?.field),y=trackerValue(b,key,column?.field),empty=(v:unknown)=>v===null||v===undefined||v==="";
    if(empty(x)||empty(y))return empty(x)===empty(y)?0:empty(x)?1:-1;
    return (numeric?Number(x)-Number(y):String(x).localeCompare(String(y),undefined,{numeric:true}))*(ascending?1:-1);
  });
}


export function trackerWorkbookLayout(project:Project,section:TrackerSection){
  return section==="procurement"?project.procurementWorkbook??project.trackerWorkbook:project.trackerWorkbook;
}

export function trackerDisplayColumns(project:Project,section:TrackerSection,workbookView:boolean):TrackerColumn[]{
  const layout=trackerWorkbookLayout(project,section);
  if(!layout?.columns.length||!workbookView)return TRACKER_COLUMNS[section];
  const workbook=layout.columns
    .filter(column=>section==="tds"||column.procurement)
    .map(column=>({...column,width:Math.max(130,Math.min(300,column.label.length*8+28))}));
  const standard=section==="procurement"?TRACKER_COLUMNS.procurement:TRACKER_COLUMNS.tds.filter(column=>column.key==="id");
  return [...workbook,...standard];
}

export function trackerFilterColumns(section:TrackerSection,columns=TRACKER_COLUMNS[section],materialLabel="Material / package"):TrackerColumn[]{
  return [col("name",materialLabel,"Material"),...columns];
}
const emptyOperators:ColumnOperator[]=["blank","notBlank"];

export function columnOperators(column:TrackerColumn):{key:ColumnOperator;label:string}[]{
  const text=[{key:"contains",label:"contains"},{key:"notContains",label:"does not contain"}] as const;
  const dates=column.kind==="date"||column.kind==="month";
  const ordered=dates||column.kind==="number"||column.kind==="money";
  const comparable=[{key:"greater",label:dates?"is after":"is greater than"},{key:"less",label:dates?"is before":"is less than"}] as const;
  const categorical=column.kind==="status"||column.key==="trade"||column.key==="group";
  return [
    ...(!ordered&&!categorical?text:[]),
    {key:"equals",label:"is"},{key:"notEquals",label:"is not"},
    ...(ordered?comparable:[]),
    {key:"blank",label:"is blank"},{key:"notBlank",label:"is not blank"},
  ];
}

export const columnNeedsValue=(operator:ColumnOperator)=>!emptyOperators.includes(operator);
export const isActiveCondition=(condition:ColumnCondition)=>!columnNeedsValue(condition.operator)||!!condition.value.trim();

function matchesCondition(raw:unknown,column:TrackerColumn,operator:ColumnOperator,value:string):boolean{
  const left=String(raw??"").trim().toLowerCase(),right=value.trim().toLowerCase();
  if(operator==="blank")return left==="";
  if(operator==="notBlank")return left!=="";
  if(!left)return false;
  if(operator==="contains")return left.includes(right);
  if(operator==="notContains")return !left.includes(right);
  const numeric=column.kind==="number"||column.kind==="money";
  const a=numeric?Number(left):left;
  const b=numeric?Number(right):right;
  if(numeric&&(!Number.isFinite(a)||!Number.isFinite(b)))return false;
  if(operator==="equals")return a===b;
  if(operator==="notEquals")return a!==b;
  return operator==="greater"?a>b:a<b;
}

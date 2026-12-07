import { inRegister, Project, Row, STAGES, approved, ordered, hasBudget, variance, sum, monthly, hasOrderValue, isOverdue } from "./project";

// Overview TDS legend: no "In preparation" / "Not recorded" buckets; those items count as Pending ("Not started").
export const OVERVIEW_TDS=["Approved","Approved with comments","Under review","Revise & resubmit","Rejected","Not started"];
export const tdsBucket=(r:Row)=>OVERVIEW_TDS.includes(r.tds)?r.tds:"Not started";
// Overview procurement pipeline. Make finalised (make fixed by TDS approval or a final make, RFQ not floated yet) first,
// then one row per stage, Pending (nothing started) last. Each package appears in exactly one row.
export const PIPELINE=["Make finalised","RFQ sent","Comparison","LOI sent","PO sent","Delivered","Pending"];
export function pipelineOf(r:Row){
  switch(r.stage){
    case "RFQ sent":case "LOI sent":case "PO sent":case "Delivered":case "Comparison":return r.stage;
    case "In negotiation":return "Comparison";
    case "Make final":return "Make finalised";
    default:return r.makeFinal||approved(r)?"Make finalised":"Pending"; // Not started / Not recorded
  }
}
const submittedTds=(r:Row)=>!["Not started","In preparation","Not recorded"].includes(r.tds);
const daysBetween=(from:string,to:string)=>Math.round((Date.parse(to)-Date.parse(from))/864e5);
export const REPLY_DAYS=14;
const fixRank=(g:string)=>{const i=["first fix","second fix","third fix","last fix","final fix"].indexOf(g.toLowerCase());return i<0?9:i;};

export const comparableOrder = (r:Row) => ordered(r) && hasBudget(r) && hasOrderValue(r);

// All charts derive from the current registers. No separate summary data is saved.
export function overviewData(p:Project, group="All materials") {
  const items=p.items.filter(r=>group==="All materials"||r.group===group);
  const trades=[...new Set([...p.trades,...items.map(r=>r.trade)])].filter(Boolean);
  const tdsItems=items.filter(r=>inRegister(r,'tds')), procurementItems=items.filter(r=>inRegister(r,'procurement'));
  const orders=procurementItems.filter(ordered), comparable=orders.filter(comparableOrder);
  const tds=OVERVIEW_TDS.map(name=>({name,value:tdsItems.filter(r=>tdsBucket(r)===name).length}));
  const pipeline=PIPELINE.map(name=>({name,value:items.filter(r=>pipelineOf(r)===name).length}));
  const asOf=p.asOf||new Date().toISOString().slice(0,10);
  // Management views: what needs attention, the approval → delivery funnel and readiness per fix.
  const attention={
    tdsOverdue:items.filter(r=>inRegister(r,"tds")&&!submittedTds(r)&&isOverdue(r.submissionDue||r.due,asOf,false)).length,
    awaitingReply:items.filter(r=>r.tds==="Under review"&&r.submitted&&daysBetween(r.submitted,asOf)>REPLY_DAYS).length,
    toResubmit:items.filter(r=>r.tds==="Rejected"||r.tds==="Revise & resubmit").length,
    approvedNotOrdered:items.filter(r=>approved(r)&&!ordered(r)).length,
    ordersLate:items.filter(r=>!ordered(r)&&(isOverdue(r.poTarget,asOf,false)||isOverdue(r.required,asOf,false))).length,
  };
  const funnel=[
    {name:"Total packages",value:items.length},
    {name:"TDS submitted",value:items.filter(submittedTds).length},
    {name:"TDS approved",value:items.filter(approved).length},
    {name:"Ordered",value:items.filter(ordered).length},
    {name:"Delivered",value:items.filter(r=>r.stage==="Delivered").length},
  ];
  const fixes=[...new Set(p.items.map(r=>r.group).filter(Boolean))].sort((a,b)=>fixRank(a)-fixRank(b)).map(name=>{const rows=p.items.filter(r=>r.group===name);
    return {name,total:rows.length,approved:rows.filter(approved).length,ordered:rows.filter(ordered).length,delivered:rows.filter(r=>r.stage==="Delivered").length};});
  const stages=STAGES.map(name=>({name,value:procurementItems.filter(r=>r.stage===name).length}));
  const byTrade=trades.map(name=>{
    const rows=items.filter(r=>r.trade===name), first=rows.filter(r=>r.group==="First fix");
    const priced=rows.filter(comparableOrder);
    return {name,total:rows.length,tdsTotal:rows.filter(r=>inRegister(r,'tds')).length,procurementTotal:rows.filter(r=>inRegister(r,'procurement')).length,approved:rows.filter(r=>inRegister(r,'tds')).filter(approved).length,ordered:rows.filter(r=>inRegister(r,'procurement')).filter(ordered).length,
      first:{total:first.length,approved:first.filter(approved).length,ordered:first.filter(ordered).length,delivered:first.filter(r=>r.stage==="Delivered").length},
      within:priced.reduce((n,r)=>n+Math.max(0,variance(r)),0),over:priced.reduce((n,r)=>n+Math.max(0,-variance(r)),0),budget:sum(priced,"budget"),orderValue:sum(priced,"commitment"),comparable:priced.length};
  });
  return {items,tdsItems,procurementItems,tds,stages,pipeline,attention,funnel,fixes,asOf,byTrade,approved:tdsItems.filter(approved).length,ordered:orders.length,delivered:procurementItems.filter(r=>r.stage==="Delivered").length,
    committed:sum(orders.filter(hasOrderValue),"commitment"),unpriced:orders.filter(r=>!hasOrderValue(r)).length,
    budget:sum(comparable,"budget"),orderValue:sum(comparable,"commitment"),comparable:comparable.length,missingComparison:orders.length-comparable.length,
    within:comparable.filter(r=>variance(r)>=0).length,over:comparable.filter(r=>variance(r)<0).length,
    difference:comparable.reduce((n,r)=>n+variance(r),0),
    months:monthly(p).filter(r=>r.month<=p.asOf.slice(0,7)).slice(-6)};
}

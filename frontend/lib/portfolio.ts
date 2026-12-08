import {Project,Workspace,approved,ordered,hasOrderValue,sum,inRegister,type Row} from "./project";
import {comparableOrder} from "./overview";
export function tdsProgress(rows:Row[]){
  const approvedCount=rows.filter(approved).length;
  const submitted=rows.filter(row=>approved(row)||Boolean(row.submitted)||["Under review","Revise & resubmit","Rejected"].includes(row.tds)).length;
  return {total:rows.length,approved:approvedCount,submitted};
}
export function projectSummary(project:Project){
  const items=project.items.filter(row=>inRegister(row,"procurement"));
  const tds=tdsProgress(project.items.filter(row=>inRegister(row,"tds")));
  const orders=items.filter(ordered),priced=orders.filter(comparableOrder);
  const latest=[...project.history.map(h=>h.date),...Object.values(project.sources||{}).map(s=>s.updatedAt)].filter(Boolean).sort().at(-1)||"";
  return {project,tds,total:items.length,hasOrderStatus:items.some(r=>r.stage!=="Not recorded"),hasDeliveryStatus:items.some(r=>r.delivered!=null||r.stage==="Delivered"),ordered:orders.length,
    delivered:items.filter(r=>r.stage==="Delivered").length,
    orderValue:sum(orders.filter(hasOrderValue),"commitment"),pricedOrders:orders.filter(hasOrderValue).length,
    missingOrderValues:orders.filter(r=>!hasOrderValue(r)).length,
    comparable:priced.length,missingComparison:orders.length-priced.length,
    difference:sum(priced,"budget")-sum(priced,"commitment"),
    firstFix:{hasDeliveryStatus:items.some(r=>r.group==="First fix"&&(r.delivered!=null||r.stage==="Delivered")),total:items.filter(r=>r.group==="First fix").length,delivered:items.filter(r=>r.group==="First fix"&&r.stage==="Delivered").length},
    latest,hasRecords:!!(items.length||tds.total||project.design.length||project.expenses.length||project.bills.length||project.fronts.length||project.milestones.length||project.recurring.length)};
}
export function portfolioSummary(workspace:Workspace){
  const projects=workspace.projects.filter(p=>!p.demo).map(projectSummary);
  return {projects,total:projects.reduce((n,p)=>n+p.total,0),tds:projects.reduce((total,p)=>({
    total:total.total+p.tds.total,
    approved:total.approved+p.tds.approved,
    submitted:total.submitted+p.tds.submitted,
  }),{total:0,approved:0,submitted:0}),
    ordered:projects.reduce((n,p)=>n+p.ordered,0),orderValue:projects.reduce((n,p)=>n+p.orderValue,0),
    pricedOrders:projects.reduce((n,p)=>n+p.pricedOrders,0),missingOrderValues:projects.reduce((n,p)=>n+p.missingOrderValues,0),
    withRecords:projects.filter(p=>p.hasRecords).length};
}
export const projectHref=(id:string)=>`/?project=${encodeURIComponent(id)}`;
export function updatedLabel(value:string){return value?new Date(value).toLocaleDateString("en-GB",{day:"2-digit",month:"short",year:"numeric",timeZone:"Asia/Kolkata"}):"No updates yet";}

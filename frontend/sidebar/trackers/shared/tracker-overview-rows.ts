// Turns the TDS and Procurement tracker items of a project into the material rows the Overview charts read.
// One row per TDS tracker submittal; its procurement stage comes from the Procurement tracker item with the
// same Document No. Tracker values are mapped to the Overview's labels (statuses and stages).
import type {Row} from "@/lib/project";
import {latestRevision,latestStatus,type TdsItem} from "@/sidebar/trackers/tds/schema";
import {stageOf,totalDelivered,type ProcItem} from "@/sidebar/trackers/procurement/schema";

const TDS_LABEL:Record<string,string>={"Approved":"Approved","Approved with Comments":"Approved with comments","Under Review":"Under review","Rejected":"Rejected"};

function stageLabel(item:ProcItem|undefined){
  if(!item)return "Not started";
  switch(stageOf(item)){
    case "Not Started":return "Not started";
    case "RFQ Floated":return "RFQ sent";
    case "Comparison Done":return "Comparison";
    case "Fully Delivered":return "Delivered";
    default:return item.orderType==="LOI"?"LOI sent":"PO sent"; // PO / LOI issued, indent, manufacturing, part delivered
  }
}
/** Earliest required-by date of a lot that is not delivered yet. */
const nextRequired=(p:ProcItem)=>p.lots.filter(l=>l.requiredBy&&!l.deliveryDate).map(l=>l.requiredBy as string).sort()[0]??"";

export function trackerRows(tds:TdsItem[],procurement:ProcItem[]):Row[]{
  const byDoc=new Map(procurement.map(p=>[p.documentNo.trim().toLowerCase(),p]));
  return tds.map(t=>{
    const proc=byDoc.get(t.documentNo.trim().toLowerCase()),status=latestStatus(t),rev=latestRevision(t);
    return {id:t.id,name:t.description,trade:t.service,group:(t.installationPriority??"").replace(/ Fix$/," fix"),
      tds:status?TDS_LABEL[status]:"Not started",stage:stageLabel(proc),delivered:proc&&totalDelivered(proc)>0?totalDelivered(proc):null,
      // Dates and values the management charts read (same field names as the older registers).
      due:rev?.submissionDate?"":rev?.targetDate??"",submitted:rev?.submissionDate??"",reply:rev?.replyDate??"",
      makeFinal:!!proc?.finalMake?.trim(),poTarget:proc?.poTargetDate??"",orderDate:proc?.poDate??"",
      commitment:proc?.orderValue??null,required:proc?nextRequired(proc):""};
  });
}

/** Overview status label → TDS tracker filter value (used when the Overview opens the TDS tracker). */
export const TRACKER_STATUS:Record<string,string>={"Approved":"Approved","Approved with comments":"Approved with Comments","Under review":"Under Review","Rejected":"Rejected","Not started":"Pending","All approvals":"All approvals"};

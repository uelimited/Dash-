import {trackerValue, type TrackerColumn, type TrackerSection} from "./tracker";
import type {Row} from "./project";

function excelValue(row:Row,column:TrackerColumn){
  const raw=trackerValue(row,column.key,column.field);
  if(raw==null||raw==="")return null;
  if(column.key.startsWith("xlsx:")&&typeof raw==="number")return raw;
  if(column.kind==="number"||column.kind==="money"){
    const number=Number(raw);
    return Number.isFinite(number)?number:String(raw);
  }
  if(column.kind==="date"&&/^\d{4}-\d{2}-\d{2}$/.test(String(raw))){
    const date=new Date(String(raw)+"T00:00:00Z");
    if(Number.isFinite(date.getTime()))return date;
  }
  if(column.kind==="link"&&!/^https?:\/\//i.test(String(raw)))return null;
  return String(raw);
}

export async function buildTrackerExcel(rows:Row[],columns:TrackerColumn[],section:TrackerSection,materialLabel="Material / package",workbookView=false){
  const {default:ExcelJS}=await import("exceljs");
  const workbook=new ExcelJS.Workbook();
  const headerRow=workbookView?2:1;
  const sheet=workbook.addWorksheet(section==="tds"?"TDS":"Procurement",{
    views:[{state:"frozen",xSplit:2,ySplit:headerRow}],
  });
  sheet.columns=[
    {width:7},
    {width:44},
    ...columns.map(column=>({
      width:Math.max(Math.ceil(column.width/8),column.label.length+2),
      style:column.kind==="date"?{numFmt:"dd mmm yyyy"}:
        column.kind==="money"?{numFmt:'#,##0.00'}:
        column.kind==="notes"?{alignment:{wrapText:true}}:undefined,
    })),
  ];
  if(workbookView)sheet.addRow(["Dash Workbook Columns","",...columns.map(column=>column.group)]);
  sheet.addRow(["#",materialLabel,...columns.map(column=>column.label)]);
  sheet.getRow(headerRow).font={bold:true,color:{argb:"FFFFFFFF"}};
  sheet.getRow(headerRow).fill={type:"pattern",pattern:"solid",fgColor:{argb:"FF25476D"}};
  rows.forEach((row,index)=>sheet.addRow([index+1,String(row.name??""),...columns.map(column=>excelValue(row,column))]));
  sheet.autoFilter={from:{row:headerRow,column:1},to:{row:headerRow,column:columns.length+2}};
  return workbook.xlsx.writeBuffer();
}

export async function downloadTrackerExcel(rows:Row[],columns:TrackerColumn[],section:TrackerSection,projectCode:string,materialLabel?:string,workbookView=false){
  const buffer=await buildTrackerExcel(rows,columns,section,materialLabel,workbookView);
  const blob=new Blob([buffer],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"});
  const url=URL.createObjectURL(blob);
  const link=document.createElement("a");
  const safeCode=projectCode.replace(/[^a-zA-Z0-9_-]+/g,"-").replace(/^-+|-+$/g,"");
  link.href=url;
  link.download=[safeCode,section==="tds"?"TDS":"Procurement"].filter(Boolean).join("-")+".xlsx";
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(()=>URL.revokeObjectURL(url),30000);
}

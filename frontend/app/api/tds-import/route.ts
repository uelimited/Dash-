import {isLocalRequest} from "@/lib/local-request";
import {databaseError,importTdsWorkbook,tdsImportFile,tdsImportHistory} from "../../../../backend/sqlite/workspace";
import {maxUploadBytes} from "@/lib/server-tds-import";
import {RowEditError} from "@/lib/row-edits";

export const runtime="nodejs";
export const dynamic="force-dynamic";
const headers={"Cache-Control":"private, no-store"};
const xlsxType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

async function handle(request:Request){
  try{
    const url=new URL(request.url);
    if(!isLocalRequest(request))throw new RowEditError("Request origin is not allowed.",403);
    const projectId=url.searchParams.get("project")||"";
    if(!projectId||projectId.length>191)throw new RowEditError("Select a project.");

    if(request.method==="GET"){
      const id=url.searchParams.get("file");
      if(!id)return Response.json(await tdsImportHistory(projectId),{headers});
      const file=await tdsImportFile(projectId,id);
      const encoded=encodeURIComponent(file.filename).replace(/['()*]/g,char=>"%"+char.charCodeAt(0).toString(16));
      return new Response(Uint8Array.from(file.bytes),{headers:{
        ...headers,"Content-Type":xlsxType,"X-Content-Type-Options":"nosniff",
        "Content-Disposition":"attachment; filename*=UTF-8''"+encoded,
      }});
    }

    if(request.headers.get("x-dash-request")!=="1"||request.headers.get("content-type")!==xlsxType)
      throw new RowEditError("Upload a .xlsx workbook.",415);
    const filename=url.searchParams.get("name")||"";
    if(!/^[^/\\\p{Cc}]{1,200}\.xlsx$/iu.test(filename))throw new RowEditError("Choose a valid .xlsx filename.");
    const reader=request.body?.getReader();
    if(!reader)throw new RowEditError("Choose a workbook first.");
    const chunks:Uint8Array[]=[];
    let size=0;
    while(true){
      const {value,done}=await reader.read();
      if(done)break;
      size+=value.length;
      if(size>maxUploadBytes){await reader.cancel();throw new RowEditError("Choose an Excel file up to 5 MB.",413);}
      chunks.push(value);
    }

    const digest=request.headers.get("x-dash-preview-digest");
    const version=request.headers.get("x-dash-preview-version");
    const selection=request.headers.get("x-dash-preview-selection");
    if((digest!==null||version!==null||selection!==null)&&(!digest||!version||!selection||!/^([01]){1,3000}$/.test(selection)||!/^\d+$/.test(version)||!/^\p{ASCII_Hex_Digit}{64}$/u.test(digest)))
      throw new RowEditError("Preview the workbook before applying it.");
    const apply=digest&&version&&selection?{digest,version:Number(version),selection}:undefined;
    const result=await importTdsWorkbook({projectId,filename,bytes:Buffer.concat(chunks),email:"Local user",apply});
    return Response.json(result,{headers});
  }catch(error){
    const problem=databaseError(error);
    return Response.json({error:problem.error},{status:problem.status,headers});
  }
}
export {handle as GET,handle as POST};

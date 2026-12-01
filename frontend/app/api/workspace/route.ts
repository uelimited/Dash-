import {isLocalRequest} from "@/lib/local-request";
import {workspaceOperation,databaseError} from '../../../../backend/sqlite/workspace';

export const runtime='nodejs';
export const dynamic='force-dynamic';
const headers={'Cache-Control':'no-store'};


async function handle(request:Request){
  try{
    if(!isLocalRequest(request))return Response.json({error:'Request origin is not allowed.'},{status:403,headers});
    let input;
    if(request.method!=='GET'){
      if(request.headers.get('x-dash-request')!=='1'||!request.headers.get('content-type')?.includes('application/json'))return Response.json({error:'Invalid request.'},{status:403,headers});
      // Bound incoming snapshots without relying on the client Content-Length header.
      const reader=request.body?.getReader();
      if(!reader)return Response.json({error:'Missing request body.'},{status:400,headers});
      const chunks:Uint8Array[]=[];let size=0;
      while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>20*1024*1024){await reader.cancel();return Response.json({error:'Import is larger than 20 MB.'},{status:413,headers});}chunks.push(value);}
      input=JSON.parse(Buffer.concat(chunks).toString('utf8'));
    }
    return Response.json(await workspaceOperation(request.method,input),{headers});
  }catch(error){const result=databaseError(error);return Response.json({error:result.error},{status:result.status,headers});}
}
export {handle as GET,handle as POST,handle as PATCH,handle as PUT,handle as DELETE};

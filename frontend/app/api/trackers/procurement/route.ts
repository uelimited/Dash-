import {guardTrackerRequest,noStore} from '../../../../../backend/trackers/guard';
import {readProcurement,createProcurement,updateProcurement,updateManyProcurement,deleteProcurement,procurementError} from '../../../../../backend/trackers/procurement/repository';

export const runtime='nodejs';
export const dynamic='force-dynamic';

async function handle(request:Request){
  try{
    const guard=await guardTrackerRequest(request);
    if('denied' in guard)return guard.denied;
    const input=guard.body as any;
    switch(request.method){
      case 'GET':return Response.json(await readProcurement(new URL(request.url).searchParams.get('project')),{headers:noStore});
      case 'POST':return Response.json({item:await createProcurement(input?.projectId,input?.item)},{headers:noStore});
      case 'PATCH':return Response.json({item:await updateProcurement(input?.id,input?.version,input?.item)},{headers:noStore});
      case 'PUT':return Response.json({items:await updateManyProcurement(input?.changes)},{headers:noStore});
      case 'DELETE':await deleteProcurement(input?.id,input?.version);return Response.json({ok:true},{headers:noStore});
    }
    return Response.json({error:'Unsupported operation.'},{status:405,headers:noStore});
  }catch(error){const r=procurementError(error);return Response.json({error:r.error},{status:r.status,headers:noStore});}
}
export {handle as GET,handle as POST,handle as PATCH,handle as PUT,handle as DELETE};

import {promises as fs} from 'node:fs';
import path from 'node:path';
import {guardTrackerRequest,noStore} from '../../../../backend/trackers/guard';

export const runtime='nodejs';
export const dynamic='force-dynamic';

// Client input documents live in backend/project-documents/<project id>/<NN Category>/<file>.
// GET ?project=<id>               → list of categories and files
// GET ?project=<id>&file=<path>   → the file itself (inline, or as a download with &download=1)
const root=path.resolve(process.cwd(),'..','backend','project-documents');
const types:Record<string,string>={'.pdf':'application/pdf','.xlsx':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','.xls':'application/vnd.ms-excel','.docx':'application/vnd.openxmlformats-officedocument.wordprocessingml.document','.doc':'application/msword','.pptx':'application/vnd.openxmlformats-officedocument.presentationml.presentation','.dwg':'application/acad','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.zip':'application/zip'};
const fail=(error:string,status:number)=>Response.json({error},{status,headers:noStore});
const inside=(base:string,target:string)=>target===base||target.startsWith(base+path.sep);

export async function GET(request:Request){
  const guard=await guardTrackerRequest(request);
  if('denied' in guard)return guard.denied;
  const url=new URL(request.url),project=url.searchParams.get('project')||'',file=url.searchParams.get('file');
  if(!/^[\w-]+$/.test(project))return fail('Unknown project.',400);
  const base=path.join(root,project);
  if(file!==null){
    const target=path.resolve(base,file);
    if(!inside(base,target))return fail('File not found.',404);
    try{
      const data=await fs.readFile(target),name=path.basename(target);
      const disposition=`${url.searchParams.get('download')?'attachment':'inline'}; filename*=UTF-8''${encodeURIComponent(name)}`;
      return new Response(new Uint8Array(data),{headers:{...noStore,'Content-Type':types[path.extname(name).toLowerCase()]||'application/octet-stream','Content-Length':String(data.length),'Content-Disposition':disposition,'X-Content-Type-Options':'nosniff'}});
    }catch{return fail('File not found.',404);}
  }
  const categories:{name:string;files:{name:string;path:string;size:number;modified:string}[]}[]=[];
  async function walk(dir:string,category:string){
    const entries=await fs.readdir(dir,{withFileTypes:true}).catch(()=>[]);
    for(const entry of entries.sort((a,b)=>a.name.localeCompare(b.name,undefined,{numeric:true}))){
      const full=path.join(dir,entry.name);
      if(entry.isDirectory()){await walk(full,category?`${category} / ${entry.name}`:entry.name);continue;}
      if(!entry.isFile()||entry.name.startsWith('.'))continue;
      const stat=await fs.stat(full),label=category||'General';
      let group=categories.find(c=>c.name===label);
      if(!group)categories.push(group={name:label,files:[]});
      group.files.push({name:entry.name,path:path.relative(base,full).split(path.sep).join('/'),size:stat.size,modified:stat.mtime.toISOString()});
    }
  }
  await walk(base,'');
  return Response.json({categories},{headers:noStore});
}

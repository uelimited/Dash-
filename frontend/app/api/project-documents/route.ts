import {createWriteStream,promises as fs} from 'node:fs';
import path from 'node:path';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {getAdmin,getViewer} from '../../../../backend/auth/auth.mjs';
import {authSettings} from '../../../../backend/auth/config.mjs';
import {DOCUMENT_CATEGORIES,DRAWINGS_FOLDER,DRAWING_DISCIPLINES,MAX_DOCUMENT_BYTES} from '@/lib/documents';

export const runtime='nodejs';
export const dynamic='force-dynamic';

// Client input documents live in backend/project-documents/<project id>/<NN Category>/[<discipline>/]<file>.
// GET  ?project=<id>                         → categories and their files
// GET  ?project=<id>&file=<path>[&download=1] → the file itself
// POST ?project=<id>&folder=<NN Category>&name=<file name>[&discipline=<d>]  body: the file bytes (admin only)
const root=path.resolve(process.cwd(),'..','backend','project-documents');
const types:Record<string,string>={'.pdf':'application/pdf','.xlsx':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','.xls':'application/vnd.ms-excel','.docx':'application/vnd.openxmlformats-officedocument.wordprocessingml.document','.doc':'application/msword','.pptx':'application/vnd.openxmlformats-officedocument.presentationml.presentation','.dwg':'application/acad','.dxf':'application/dxf','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.zip':'application/zip'};
const headers={'Cache-Control':'no-store'};
const fail=(error:string,status:number)=>Response.json({error},{status,headers});
const inside=(base:string,target:string)=>target.startsWith(base+path.sep);
const ordered=(a:{name:string},b:{name:string})=>a.name.localeCompare(b.name,undefined,{numeric:true});

// Same access rules as /api/workspace: invited viewers can read, only the admin can upload.
async function guard(request:Request):Promise<Response|null>{
  const url=new URL(request.url),host=request.headers.get('host'),settings=authSettings();
  if(!settings.allowedOrigins.includes(url.origin)||!host||!settings.allowedOrigins.some((value:string)=>new URL(value).host===host))return fail('Request origin is not allowed.',403);
  if(settings.requireLogin&&!await getViewer(request.headers))return fail('Sign in with an invited email to view documents.',401);
  const origin=request.headers.get('origin'),site=request.headers.get('sec-fetch-site');
  if(site==='cross-site'||(origin&&origin!==url.origin))return fail('Request origin is not allowed.',403);
  if(request.method==='GET')return null;
  try{if(!await getAdmin(request.headers))return fail('Admin login is required to upload documents.',401);}
  catch{return fail('Admin verification is unavailable. Please try again.',503);}
  if(request.headers.get('x-dash-request')!=='1')return fail('Invalid request.',403);
  return null;
}
function projectFolder(url:URL){const project=url.searchParams.get('project')||'';return /^[\w-]+$/.test(project)?path.join(root,project):null;}

export async function GET(request:Request){
  const denied=await guard(request);if(denied)return denied;
  const url=new URL(request.url),base=projectFolder(url),file=url.searchParams.get('file');
  if(!base)return fail('Unknown project.',400);
  if(file!==null){
    const target=path.resolve(base,file);
    if(!inside(base,target))return fail('File not found.',404);
    try{
      const data=await fs.readFile(target),name=path.basename(target);
      const disposition=`${url.searchParams.get('download')?'attachment':'inline'}; filename*=UTF-8''${encodeURIComponent(name)}`;
      return new Response(new Uint8Array(data),{headers:{...headers,'Content-Type':types[path.extname(name).toLowerCase()]||'application/octet-stream','Content-Length':String(data.length),'Content-Disposition':disposition,'X-Content-Type-Options':'nosniff'}});
    }catch{return fail('File not found.',404);}
  }
  // Every standard category is listed, empty or not, followed by any other folder found on disk.
  const folders:string[]=DOCUMENT_CATEGORIES.map(c=>c.folder);
  const top=await fs.readdir(base,{withFileTypes:true}).catch(()=>[]);
  for(const entry of top.sort(ordered))if(entry.isDirectory()&&!folders.includes(entry.name))folders.push(entry.name);
  const categories=[];
  for(const folder of folders){
    const files:{name:string;path:string;size:number;modified:string;sub:string}[]=[];
    async function walk(dir:string,sub:string){
      for(const entry of (await fs.readdir(dir,{withFileTypes:true}).catch(()=>[])).sort(ordered)){
        const full=path.join(dir,entry.name);
        if(entry.isDirectory()){await walk(full,sub?`${sub} / ${entry.name}`:entry.name);continue;}
        if(!entry.isFile()||entry.name.startsWith('.')||entry.name.endsWith('.upload'))continue;
        const stat=await fs.stat(full);
        files.push({name:entry.name,path:path.relative(base!,full).split(path.sep).join('/'),size:stat.size,modified:stat.mtime.toISOString(),sub});
      }
    }
    await walk(path.join(base,folder),'');
    categories.push({folder,files});
  }
  const loose=[];
  for(const entry of top)if(entry.isFile()&&!entry.name.startsWith('.')){const stat=await fs.stat(path.join(base,entry.name));loose.push({name:entry.name,path:entry.name,size:stat.size,modified:stat.mtime.toISOString(),sub:''});}
  if(loose.length)categories.push({folder:'General',files:loose});
  return Response.json({categories},{headers});
}

export async function POST(request:Request){
  const denied=await guard(request);if(denied)return denied;
  const url=new URL(request.url),base=projectFolder(url);
  if(!base)return fail('Unknown project.',400);
  const folder=url.searchParams.get('folder')||'';
  if(!DOCUMENT_CATEGORIES.some(c=>c.folder===folder))return fail('Choose a document category.',400);
  const discipline=url.searchParams.get('discipline')||'';
  if(discipline&&(folder!==DRAWINGS_FOLDER||!(DRAWING_DISCIPLINES as readonly string[]).includes(discipline)))return fail('Unknown drawing discipline.',400);
  // Keep the client's file name, minus anything a path or Windows would reject.
  const original=path.basename((url.searchParams.get('name')||'').replace(/\\/g,'/')).replace(/[<>:"/\\|?*\u0000-\u001f]/g,'_').replace(/^[.\s]+|[.\s]+$/g,'').slice(0,180);
  if(!original)return fail('The file needs a name.',400);
  const length=Number(request.headers.get('content-length')||0);
  if(length>MAX_DOCUMENT_BYTES)return fail('Files can be up to 200 MB.',413);
  if(!request.body)return fail('The file is empty.',400);
  const dir=path.join(base,folder,discipline);
  if(!inside(root,dir))return fail('Unknown project.',400);
  await fs.mkdir(dir,{recursive:true});
  // Never overwrite: a second file with the same name becomes "name (2).pdf".
  const ext=path.extname(original),stem=original.slice(0,original.length-ext.length);
  let name=original,n=1;
  while(await fs.stat(path.join(dir,name)).then(()=>true,()=>false))name=`${stem} (${++n})${ext}`;
  const target=path.join(dir,name),temp=`${target}.${process.pid}.upload`;
  let size=0;
  try{
    const counted=Readable.fromWeb(request.body as any).on('data',(chunk:Buffer)=>{size+=chunk.length;if(size>MAX_DOCUMENT_BYTES)counted.destroy(new Error('too large'));});
    await pipeline(counted,createWriteStream(temp,{flags:'wx'}));
    if(!size)throw new Error('empty');
    await fs.rename(temp,target);
  }catch(error){
    await fs.rm(temp,{force:true});
    const message=error instanceof Error?error.message:'';
    return message==='too large'?fail('Files can be up to 200 MB.',413):message==='empty'?fail('The file is empty.',400):fail('The file could not be saved.',500);
  }
  return Response.json({path:path.relative(base,target).split(path.sep).join('/'),size},{headers});
}

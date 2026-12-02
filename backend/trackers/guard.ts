import {getAdmin,getViewer} from '../auth/auth.mjs';
import {authSettings} from '../auth/config.mjs';

// Same access rules as /api/workspace: invited viewers can read, only the admin can write.
export const noStore={'Cache-Control':'no-store'};
const deny=(error:string,status:number)=>Response.json({error},{status,headers:noStore});

export async function guardTrackerRequest(request:Request):Promise<{denied:Response}|{body:unknown}>{
  const url=new URL(request.url),host=request.headers.get('host');
  const settings=authSettings();
  if(!settings.allowedOrigins.includes(url.origin)||!host||!settings.allowedOrigins.some((value:string)=>new URL(value).host===host))return {denied:deny('Request origin is not allowed.',403)};
  if(settings.requireLogin&&!await getViewer(request.headers))return {denied:deny('Sign in with an invited email to view trackers.',401)};
  const origin=request.headers.get('origin'),site=request.headers.get('sec-fetch-site');
  if(site==='cross-site'||(origin&&origin!==url.origin))return {denied:deny('Request origin is not allowed.',403)};
  if(request.method==='GET')return {body:null};
  try{if(!await getAdmin(request.headers))return {denied:deny('Admin login is required to make changes.',401)};}
  catch{return {denied:deny('Admin verification is unavailable. Please try again.',503)};}
  if(request.headers.get('x-dash-request')!=='1'||!request.headers.get('content-type')?.includes('application/json'))return {denied:deny('Invalid request.',403)};
  const text=await request.text();
  if(text.length>2*1024*1024)return {denied:deny('Request is too large.',413)};
  return {body:JSON.parse(text)};
}

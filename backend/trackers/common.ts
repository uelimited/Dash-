import type {PoolConnection, RowDataPacket} from 'mysql2/promise';
import {trackerPool} from './db';

export const idValid=(v:unknown):v is string=>typeof v==='string'&&v.length>0&&v.length<=36;
export const versionValid=(v:unknown):v is number=>typeof v==='number'&&Number.isInteger(v);

export async function transaction<T>(work:(c:PoolConnection)=>Promise<T>):Promise<T>{
  const c=await trackerPool().getConnection();
  try{await c.beginTransaction();const result=await work(c);await c.commit();return result;}
  catch(error){await c.rollback();throw error;}
  finally{c.release();}
}

/**
 * A tracker project has the same id as its dashboard project (dash_projects). The row is created on first use.
 * `notFound` builds the tracker's own error type, so the API answers 404.
 */
export async function ensureProject(c:Pick<PoolConnection,'query'|'execute'>,projectId:string,notFound:()=>Error){
  const [dash]=await c.query<RowDataPacket[]>('SELECT id,name,code FROM dash_projects WHERE id=?',[projectId]);
  if(!dash.length)throw notFound();
  const [existing]=await c.query<RowDataPacket[]>('SELECT id FROM tracker_projects WHERE id=?',[projectId]);
  if(!existing.length){
    try{await c.execute('INSERT INTO tracker_projects (id,code,name) VALUES (?,?,?)',[projectId,dash[0].code,dash[0].name]);}
    catch(error:any){
      if(error?.code!=='ER_DUP_ENTRY')throw error;
      await c.execute('INSERT IGNORE INTO tracker_projects (id,code,name) VALUES (?,?,?)',[projectId,`${dash[0].code} (${projectId.slice(0,8)})`,dash[0].name]);
    }
  }
  return {id:dash[0].id as string,code:dash[0].code as string,name:dash[0].name as string};
}

/** Maps database / request failures to an API status and a message people can act on. */
export function databaseError(error:unknown,tracker:string){
  if(error instanceof SyntaxError)return {status:400,error:'The request contains invalid JSON.'};
  const code=(error as any)?.code;
  if(code==='ER_DUP_ENTRY')return {status:409,error:'This Document No. already exists in this project.'};
  if(code==='ER_NO_SUCH_TABLE')return {status:503,error:`${tracker} tables are missing. Run "npm run db:setup" in the Dash folder.`};
  if((error as Error)?.message==='MYSQL_NOT_CONFIGURED')return {status:503,error:'MySQL setup is required. Run backend/setup-mysql.ps1 in the Dash folder.'};
  if(code==='ECONNREFUSED'||code==='ETIMEDOUT')return {status:503,error:'MySQL is unavailable. Start the MySQL service and retry.'};
  console.error(error);
  return {status:503,error:'The database request failed. Your changes have not been saved. Please retry.'};
}

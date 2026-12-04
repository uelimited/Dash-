import {transaction as inTransaction,type Connection,type RowDataPacket} from '../database/database.mjs';

export const idValid=(v:unknown):v is string=>typeof v==='string'&&v.length>0&&v.length<=36;
export const versionValid=(v:unknown):v is number=>typeof v==='number'&&Number.isInteger(v);

/** Runs `work` in one database transaction: all of it is saved, or none of it. */
export function transaction<T>(work:(c:Connection)=>Promise<T>):Promise<T>{return inTransaction(work);}

/**
 * A tracker project has the same id as its dashboard project (dash_projects). Its row is created the first
 * time something is saved in a tracker; reading (create:false) never writes, so opening a tracker leaves the
 * database file unchanged.
 * `notFound` builds the tracker's own error type, so the API answers 404.
 */
export async function ensureProject(c:Pick<Connection,'query'|'execute'>,projectId:string,notFound:()=>Error,{create=true}:{create?:boolean}={}){
  const [dash]=await c.query<RowDataPacket[]>('SELECT id,name,code FROM dash_projects WHERE id=?',[projectId]);
  if(!dash.length)throw notFound();
  if(create){
    const [existing]=await c.query<RowDataPacket[]>('SELECT id FROM tracker_projects WHERE id=?',[projectId]);
    if(!existing.length){
      try{await c.execute('INSERT INTO tracker_projects (id,code,name) VALUES (?,?,?)',[projectId,dash[0].code,dash[0].name]);}
      catch(error:any){
        if(error?.code!=='ER_DUP_ENTRY')throw error;
        await c.execute('INSERT OR IGNORE INTO tracker_projects (id,code,name) VALUES (?,?,?)',[projectId,`${dash[0].code} (${projectId.slice(0,8)})`,dash[0].name]);
      }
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
  if(code==='NODE_SQLITE_MISSING')return {status:503,error:(error as Error).message};
  if(code==='ER_LOCK_WAIT_TIMEOUT')return {status:503,error:'The database is busy (another program is using backend/data/dash.sqlite). Retry in a moment.'};
  console.error(error);
  return {status:503,error:'The database request failed. Your changes have not been saved. Please retry.'};
}

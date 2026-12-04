import {randomUUID} from 'node:crypto';
import type {PoolConnection, RowDataPacket, ResultSetHeader} from 'mysql2/promise';
import {trackerPool} from './db';
import {idValid,versionValid,transaction,ensureProject,databaseError} from './common';
import {validateFlat,FlatValidationError,type FlatField,type FlatItem,type FlatPayload,type FlatValues} from '../../frontend/trackers/shared/flat';

/**
 * Load / add / save / delete for a flat tracker table (one column per field, see frontend/trackers/shared/flat.ts).
 * The table needs: id, project_id, position, version and one column per field.
 */
export function flatRepository({table,fields,noun,tracker,docKey,legacy={}}:{table:string;fields:FlatField[];noun:string;tracker:string;docKey?:string;
  /** Older stored values read as their current option, per field key (e.g. status "Submitted" → "Under Review"). */
  legacy?:Record<string,Record<string,string>>}){
  const columnList=fields.map(f=>f.column).join(',');
  const values=(v:FlatValues)=>fields.map(f=>f.kind==='bool'?(v[f.key]?1:0):v[f.key]);
  const toItem=(row:RowDataPacket):FlatItem=>({
    ...Object.fromEntries(fields.map(f=>[f.key,f.kind==='bool'?!!row[f.column]:legacy[f.key]?.[row[f.column]]??row[f.column]])),
    id:row.id,projectId:row.project_id,position:row.position,version:row.version,
  } as FlatItem);
  const label=(v:FlatValues)=>String((docKey&&v[docKey])||noun);
  const project=(c:Pick<PoolConnection,'query'|'execute'>,id:string)=>ensureProject(c,id,()=>new FlatValidationError('Project not found.',404));
  const loadItem=async(c:PoolConnection,id:string)=>{const [rows]=await c.query<RowDataPacket[]>(`SELECT * FROM ${table} WHERE id=?`,[id]);return toItem(rows[0]);};
  const validate=(raw:unknown)=>validateFlat(fields,raw,noun);

  async function applyUpdate(c:PoolConnection,id:string,version:number,input:FlatValues){
    const [result]=await c.execute<ResultSetHeader>(`UPDATE ${table} SET ${fields.map(f=>`${f.column}=?`).join(',')},version=version+1 WHERE id=? AND version=?`,[...values(input),id,version]);
    if(!result.affectedRows)throw new FlatValidationError(`${label(input)} was changed or deleted by someone else. Reload and try again.`,409);
    return loadItem(c,id);
  }

  return {
    async read(projectId:string|null):Promise<FlatPayload>{
      if(!idValid(projectId))throw new FlatValidationError(`Open the ${tracker} from a project.`);
      const pool=trackerPool();
      const p=await project(pool,projectId);
      const [rows]=await pool.query<RowDataPacket[]>(`SELECT * FROM ${table} WHERE project_id=? ORDER BY position`,[p.id]);
      return {project:p,items:rows.map(toItem)};
    },
    async create(projectId:unknown,raw:unknown):Promise<FlatItem>{
      if(!idValid(projectId))throw new FlatValidationError('Select a project.');
      const input=validate(raw);
      return transaction(async c=>{
        await project(c,projectId);
        await c.query('SELECT id FROM tracker_projects WHERE id=? FOR UPDATE',[projectId]);
        const [max]=await c.query<RowDataPacket[]>(`SELECT COALESCE(MAX(position)+1,0) AS next FROM ${table} WHERE project_id=?`,[projectId]);
        const id=randomUUID();
        await c.execute(`INSERT INTO ${table} (id,project_id,position,${columnList}) VALUES (?,?,?,${fields.map(()=>'?').join(',')})`,[id,projectId,Number(max[0].next),...values(input)]);
        return loadItem(c,id);
      });
    },
    async update(id:unknown,version:unknown,raw:unknown):Promise<FlatItem>{
      if(!idValid(id)||!versionValid(version))throw new FlatValidationError(`Invalid ${noun}.`);
      const input=validate(raw);
      return transaction(c=>applyUpdate(c,id,version,input));
    },
    /** Saves several edited rows at once (the "Save" bar). All rows are saved, or none. */
    async updateMany(changes:unknown):Promise<FlatItem[]>{
      if(!Array.isArray(changes)||!changes.length||changes.length>500)throw new FlatValidationError('There are no changes to save.');
      const parsed=changes.map((change:any)=>{
        if(!idValid(change?.id)||!versionValid(change?.version))throw new FlatValidationError(`Invalid ${noun}.`);
        return {id:change.id as string,version:change.version as number,input:validate(change.item)};
      });
      return transaction(async c=>{const saved:FlatItem[]=[];for(const p of parsed)saved.push(await applyUpdate(c,p.id,p.version,p.input));return saved;});
    },
    async remove(id:unknown,version:unknown){
      if(!idValid(id)||!versionValid(version))throw new FlatValidationError(`Invalid ${noun}.`);
      const [result]=await trackerPool().execute<ResultSetHeader>(`DELETE FROM ${table} WHERE id=? AND version=?`,[id,version]);
      if(!result.affectedRows)throw new FlatValidationError(`This ${noun} was changed or deleted by someone else. Reload and try again.`,409);
    },
    error(error:unknown){
      if(error instanceof FlatValidationError)return {status:error.status,error:error.message};
      return databaseError(error,tracker);
    },
  };
}

/** Next.js route handler (GET / POST / PATCH / PUT / DELETE) for a flat tracker. */
export function flatRoute(repo:ReturnType<typeof flatRepository>,guard:(r:Request)=>Promise<{denied:Response}|{body:unknown}>,noStore:Record<string,string>){
  return async function handle(request:Request){
    try{
      const g=await guard(request);
      if('denied' in g)return g.denied;
      const input=g.body as any;
      switch(request.method){
        case 'GET':return Response.json(await repo.read(new URL(request.url).searchParams.get('project')),{headers:noStore});
        case 'POST':return Response.json({item:await repo.create(input?.projectId,input?.item)},{headers:noStore});
        case 'PATCH':return Response.json({item:await repo.update(input?.id,input?.version,input?.item)},{headers:noStore});
        case 'PUT':return Response.json({items:await repo.updateMany(input?.changes)},{headers:noStore});
        case 'DELETE':await repo.remove(input?.id,input?.version);return Response.json({ok:true},{headers:noStore});
      }
      return Response.json({error:'Unsupported operation.'},{status:405,headers:noStore});
    }catch(error){const r=repo.error(error);return Response.json({error:r.error},{status:r.status,headers:noStore});}
  };
}

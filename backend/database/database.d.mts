// Types for database.mjs (the SQLite storage layer).
export type Row=Record<string,any>;
/** A row from a SELECT. */
export type RowDataPacket=Row;
/** The result of an INSERT / UPDATE / DELETE. */
export type ResultSetHeader={affectedRows:number;insertId:number};
export interface Connection{
  query<T=any>(sql:string,params?:readonly unknown[]):Promise<[T,unknown[]]>;
  execute<T=any>(sql:string,params?:readonly unknown[]):Promise<[T,unknown[]]>;
}
export type PoolConnection=Connection;
export interface ScriptConnection extends Connection{
  beginTransaction():Promise<void>;
  commit():Promise<void>;
  rollback():Promise<void>;
  end():Promise<void>;
}
export const TABLES:readonly string[];
export function databaseFile():string;
export function pool():Connection;
export function transaction<T>(work:(connection:Connection)=>Promise<T>,options?:{readOnly?:boolean}):Promise<T>;
export function openConnection():ScriptConnection;

// Dash storage: one SQLite file, backend/data/dash.sqlite, committed to Git so that a pull brings every
// project and tracker row along. It uses the SQLite built into Node.js (node:sqlite, Node 22.13 or newer):
// there is no database server to install or start.
//
// The file is opened for each piece of work and closed straight after, so Git can replace it (git pull)
// while the app is running; the next request reads the new data. Reads never write to the file, so
// browsing the app leaves `git status` clean.
//
// Work is queued one at a time inside this process (a transaction never waits on itself); other
// processes, such as the Excel import scripts, wait on SQLite's own file lock.
//
// The API mirrors the small part of mysql2/promise the app used before: query/execute resolve to [rows]
// for reads and [{affectedRows,insertId}] for writes, and constraint errors carry MySQL-style codes
// (ER_DUP_ENTRY, ER_NO_SUCH_TABLE, …) so the existing error handling keeps working.
import path from 'node:path';
import {existsSync,mkdirSync,readFileSync} from 'node:fs';
import {AsyncLocalStorage} from 'node:async_hooks';

/** Every table, parents before children (the order rows can be copied in with foreign keys on). */
export const TABLES=['dash_workspace','dash_projects','dash_records','tracker_projects','tracker_tds_items','tracker_tds_revisions','tracker_procurement_items','tracker_procurement_lots','tracker_drawing_items','tracker_wms_items'];

// Kept on globalThis so the queue survives Next.js reloading this module in development.
const shared=globalThis.dashDatabase??={queue:Promise.resolve(),scope:new AsyncLocalStorage()};

function repoRoot(){const cwd=process.cwd();return ['frontend','backend'].includes(path.basename(cwd))?path.dirname(cwd):cwd;}
/** The database file. DASH_DATABASE_FILE points the app or a script at another copy. */
export function databaseFile(){return process.env.DASH_DATABASE_FILE?path.resolve(process.env.DASH_DATABASE_FILE):path.join(repoRoot(),'backend','data','dash.sqlite');}
const schemaFile=()=>path.join(repoRoot(),'backend','database','schema.sql');

function driver(){
  const sqlite=process.getBuiltinModule?.('node:sqlite');
  if(!sqlite)throw Object.assign(new Error('Dash needs Node.js 22.13 or newer, which includes SQLite. Update Node.js, then restart the app.'),{code:'NODE_SQLITE_MISSING'});
  return sqlite;
}

/** Creates any missing table from schema.sql. Never drops or changes existing data. */
function ensureSchema(db){
  const present=db.prepare(`SELECT COUNT(*) AS n FROM sqlite_master WHERE type='table' AND name IN (${TABLES.map(()=>'?').join(',')})`).get(...TABLES).n;
  if(present===TABLES.length&&db.prepare('SELECT 1 FROM dash_workspace WHERE id=1').get())return;
  db.exec(readFileSync(schemaFile(),'utf8'));
  db.prepare('INSERT OR IGNORE INTO dash_workspace (id,version,initialized) VALUES (1,0,0)').run();
}

function open(){
  const file=databaseFile();
  if(!existsSync(path.dirname(file)))mkdirSync(path.dirname(file),{recursive:true});
  const db=new (driver().DatabaseSync)(file);
  try{
    // Rollback journal (not WAL): every committed change is inside dash.sqlite itself, ready to commit to Git.
    db.exec('PRAGMA busy_timeout=10000; PRAGMA foreign_keys=ON;');
    ensureSchema(db);
    return db;
  }catch(error){db.close();throw mapError(error);}
}

const pad=(n,size=2)=>String(n).padStart(size,'0');
const localTimestamp=d=>`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(),3)}`;
/** JS value → something SQLite can store (whole numbers as integers, booleans as 0/1, dates as local text). */
function bind(value){
  if(value===undefined||value===null)return null;
  if(typeof value==='boolean')return value?1:0;
  if(typeof value==='number')return Number.isSafeInteger(value)?BigInt(value):value;
  if(typeof value==='string'||typeof value==='bigint'||value instanceof Uint8Array)return value;
  if(value instanceof Date)return localTimestamp(value);
  return JSON.stringify(value);
}

const ERROR_CODES=[
  [/UNIQUE constraint failed|PRIMARY KEY constraint failed/,'ER_DUP_ENTRY'],
  [/no such table/,'ER_NO_SUCH_TABLE'],
  [/no such column/,'ER_BAD_FIELD_ERROR'],
  [/FOREIGN KEY constraint failed/,'ER_NO_REFERENCED_ROW_2'],
  [/CHECK constraint failed/,'ER_CHECK_CONSTRAINT_VIOLATED'],
  [/NOT NULL constraint failed/,'ER_BAD_NULL_ERROR'],
  [/database is locked|database table is locked/,'ER_LOCK_WAIT_TIMEOUT'],
  [/unable to open database file/,'DATABASE_FILE_UNAVAILABLE'],
];
function mapError(error){
  if(!(error instanceof Error)||error.code!=='ERR_SQLITE_ERROR')return error;
  const code=ERROR_CODES.find(([pattern])=>pattern.test(error.message))?.[1]??'ER_SQLITE';
  return Object.assign(new Error(error.message,{cause:error}),{code,sqliteCode:error.errcode});
}

const READS=/^\s*(?:SELECT|WITH|PRAGMA|VALUES|EXPLAIN)\b/i;
function run(db,sql,params=[]){
  try{
    const statement=db.prepare(sql),values=(params??[]).map(bind);
    const reads=typeof statement.columns==='function'?statement.columns().length>0:READS.test(sql)||/\bRETURNING\b/i.test(sql);
    if(reads)return [statement.all(...values).map(row=>({...row})),[]];
    const info=statement.run(...values);
    return [{affectedRows:Number(info.changes),insertId:Number(info.lastInsertRowid)},[]];
  }catch(error){throw mapError(error);}
}

/** Runs `work` after everything queued before it in this process. */
function exclusive(work){
  const result=shared.queue.then(()=>work());
  shared.queue=result.then(()=>{},()=>{});
  return result;
}

function wrap(db){
  const statement=async(sql,params)=>run(db,sql,params);
  return {query:statement,execute:statement};
}

/**
 * Runs `work(connection)` in one transaction: all of it is saved, or none of it. A call made while a
 * transaction is already running in the same request joins that transaction.
 * readOnly takes no write lock and never touches the file.
 */
export function transaction(work,{readOnly=false}={}){
  const active=shared.scope.getStore();
  if(active)return work(active);
  return exclusive(async()=>{
    const db=open(),connection=wrap(db);
    try{
      db.exec(readOnly?'BEGIN':'BEGIN IMMEDIATE');
      const result=await shared.scope.run(connection,()=>work(connection));
      db.exec('COMMIT');
      return result;
    }catch(error){
      try{db.exec('ROLLBACK');}catch{}
      throw mapError(error);
    }finally{db.close();}
  });
}

/** Single statements outside a transaction (or inside the current one, when there is one). */
function statement(sql,params){
  const active=shared.scope.getStore();
  if(active)return active.query(sql,params);
  return exclusive(async()=>{const db=open();try{return run(db,sql,params);}finally{db.close();}});
}
const poolApi={query:statement,execute:statement};
export function pool(){return poolApi;}

/** A connection for command-line scripts (imports, checks): mysql2-style begin / commit / rollback / end. */
export function openConnection(){
  const db=open();
  return {
    query:async(sql,params)=>run(db,sql,params),
    execute:async(sql,params)=>run(db,sql,params),
    beginTransaction:async()=>{db.exec('BEGIN IMMEDIATE');},
    commit:async()=>{db.exec('COMMIT');},
    rollback:async()=>{try{db.exec('ROLLBACK');}catch{}},
    end:async()=>{try{db.close();}catch{}},
  };
}

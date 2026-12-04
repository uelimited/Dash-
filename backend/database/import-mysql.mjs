// Copies every table of the old MySQL database into SQLite (backend/data/dash.sqlite), then checks the copy
// row by row and value by value. MySQL itself is only read, never changed.
//   npm run db:import-mysql                 → stops if dash.sqlite already exists
//   npm run db:import-mysql -- --replace    → replaces it; the old file is kept as dash.sqlite.bak
// MySQL settings come from backend/mysql/.env (the same file the app used with MySQL).
import mysql from 'mysql2/promise';
import {existsSync,renameSync,rmSync} from 'node:fs';
import {isDeepStrictEqual} from 'node:util';
import {fileURLToPath} from 'node:url';
import {readConfig} from '../mysql/config.mjs';
import {TABLES,databaseFile,openConnection} from './database.mjs';

const target=databaseFile(),temp=`${target}.import`,replace=process.argv.includes('--replace');
if(existsSync(target)&&!replace){console.error(`${target} already exists. Run with --replace to overwrite it (the current file is kept as dash.sqlite.bak).`);process.exit(1);}
rmSync(temp,{force:true});rmSync(`${temp}-journal`,{force:true});

// JSON columns come back as their text, dates as 'YYYY-MM-DD' / 'YYYY-MM-DD HH:MM:SS.mmm', decimals as exact strings.
const source=await mysql.createConnection({...readConfig(fileURLToPath(new URL('../mysql/.env',import.meta.url))),dateStrings:true,
  typeCast:(field,next)=>field.type==='JSON'?field.string('utf8'):next()});
process.env.DASH_DATABASE_FILE=temp;   // openConnection() creates the new file from schema.sql
const copy=openConnection();
const report=[];
let failed=false;
try{
  await source.query('START TRANSACTION WITH CONSISTENT SNAPSHOT, READ ONLY');
  const [columnRows]=await source.query('SELECT TABLE_NAME AS t, COLUMN_NAME AS c, DATA_TYPE AS type FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() ORDER BY TABLE_NAME, ORDINAL_POSITION');
  const [[state]]=await source.query('SELECT version FROM dash_workspace WHERE id=1');
  await copy.beginTransaction();
  // schema.sql already added the empty workspace row; the copy brings the real one.
  await copy.execute('DELETE FROM dash_workspace');
  const plan=[];
  for(const table of TABLES){
    const mysqlColumns=columnRows.filter(r=>r.t===table);
    if(!mysqlColumns.length){report.push(`${table}: not in MySQL, left empty`);continue;}
    const [info]=await copy.query(`SELECT name, pk FROM pragma_table_info('${table}')`);
    const sqliteColumns=new Set(info.map(r=>r.name));
    const lost=mysqlColumns.filter(c=>!sqliteColumns.has(c.c)).map(c=>c.c);
    if(lost.length)throw new Error(`${table}: columns ${lost.join(', ')} are missing from backend/database/schema.sql`);
    const names=mysqlColumns.map(c=>c.c),key=info.filter(r=>r.pk>0).sort((a,b)=>a.pk-b.pk).map(r=>r.name);
    const [rows]=await source.query(`SELECT ${names.map(n=>`\`${n}\``).join(',')} FROM \`${table}\``);
    for(const row of rows)await copy.execute(`INSERT INTO ${table} (${names.join(',')}) VALUES (${names.map(()=>'?').join(',')})`,names.map(n=>row[n]));
    plan.push({table,columns:mysqlColumns,key,rows});
  }
  await copy.commit();

  // Check: same rows (by primary key) and the same value in every column.
  const same=(type,a,b)=>{
    if(a===null||a===undefined)return b===null||b===undefined;
    if(type==='json')return isDeepStrictEqual(JSON.parse(a),JSON.parse(b));
    if(['decimal','int','tinyint','smallint','mediumint','bigint','float','double'].includes(type))return Number(a)===Number(b);
    return String(a)===String(b);
  };
  for(const {table,columns,key,rows} of plan){
    const [copied]=await copy.query(`SELECT * FROM ${table}`);
    const byKey=new Map(copied.map(r=>[JSON.stringify(key.map(k=>r[k])),r]));
    let differences=0;
    for(const row of rows){
      const other=byKey.get(JSON.stringify(key.map(k=>row[k])));
      if(!other){differences++;continue;}
      for(const {c,type} of columns)if(!same(type,row[c],other[c])){differences++;if(differences<=3)console.error(`  ${table} ${key.map(k=>row[k]).join('/')} ${c}: MySQL ${JSON.stringify(row[c])} → SQLite ${JSON.stringify(other[c])}`);}
    }
    if(differences||copied.length!==rows.length)failed=true;
    report.push(`${table.padEnd(28)} MySQL ${String(rows.length).padStart(5)}  SQLite ${String(copied.length).padStart(5)}  ${differences||copied.length!==rows.length?`${differences} DIFFERENCES`:'identical'}`);
  }
  const [[{integrity_check:integrity}]]=await copy.query('PRAGMA integrity_check');
  const [orphans]=await copy.query('PRAGMA foreign_key_check');
  report.push(`integrity: ${integrity}, foreign keys: ${orphans.length?`${orphans.length} broken`:'ok'}, MySQL workspace version: ${state?.version}`);
  if(integrity!=='ok'||orphans.length)failed=true;
  if(!failed)await copy.query('VACUUM');
}catch(error){failed=true;await copy.rollback();console.error(`Import failed: ${error.message}`);}
finally{await copy.end();await source.query('COMMIT').catch(()=>{});await source.end();}

console.log(report.join('\n'));
if(failed){rmSync(temp,{force:true});console.error('Nothing was replaced.');process.exit(1);}
if(existsSync(target)){rmSync(`${target}.bak`,{force:true});renameSync(target,`${target}.bak`);}
renameSync(temp,target);
console.log(`Saved ${target}`);

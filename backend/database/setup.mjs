// npm run db:setup  → makes sure backend/data/dash.sqlite exists with every table, then lists what it holds.
// npm run db:check  → the same, plus SQLite's integrity and foreign-key checks.
// Existing data is never changed: missing tables are created from schema.sql, nothing else.
import {TABLES,databaseFile,openConnection} from './database.mjs';

const check=process.argv.includes('--check');
const db=openConnection();
let ok=true;
try{
  console.log(`Database: ${databaseFile()}`);
  for(const table of TABLES){const [[{n}]]=await db.query(`SELECT COUNT(*) AS n FROM ${table}`);console.log(`  ${table.padEnd(28)} ${n}`);}
  const [[workspace]]=await db.query('SELECT version, initialized FROM dash_workspace WHERE id=1');
  console.log(`  workspace version ${workspace.version}${workspace.initialized?'':' (no records yet: open the app to choose starting records)'}`);
  if(check){
    const [[{integrity_check:integrity}]]=await db.query('PRAGMA integrity_check');
    const [orphans]=await db.query('PRAGMA foreign_key_check');
    ok=integrity==='ok'&&!orphans.length;
    console.log(ok?'PASS: integrity and foreign keys are fine.':`FAIL: integrity ${integrity}, ${orphans.length} rows point at missing parents.`);
  }
}catch(error){ok=false;console.error(`Database check failed: ${error.message}`);}
finally{await db.end();}
if(!ok)process.exitCode=1;

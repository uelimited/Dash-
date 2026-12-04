// Shared runner for flat tracker Excel imports (Drawing, WMS).
// Usage of each importer: npm run tracker:<name>:import -- "<file.xlsx>" --project "<project code>" [--replace] [--dry-run]
// Without --replace, a project that already has items is left untouched.
import {randomUUID} from 'node:crypto';
import mysql from 'mysql2/promise';
import {readConfig} from '../mysql/config.mjs';

export function importArgs(){
  const args=process.argv.slice(2);
  const flag=name=>{const i=args.indexOf(name);if(i<0)return null;const v=args[i+1];args.splice(i,2);return v;};
  const option=name=>{const i=args.indexOf(name);if(i>=0)args.splice(i,1);return i>=0;};
  const replace=option('--replace'),dryRun=option('--dry-run'),project=flag('--project'),file=args[0];
  if(!file){console.error('Give the path of the Excel file.');process.exit(1);}
  if(!project&&!dryRun){console.error('Add --project "<project code>" (the code shown on the Dash home page).');process.exit(1);}
  return {file,project,replace,dryRun};
}

/** Saves `items` (objects keyed by DB column) as the project's rows in `table`, in order. */
export async function saveItems({table,label,items,warnings,project,replace,dryRun,summary}){
  if(!items.length)throw new Error('No rows were found in the sheet. Nothing was imported.');
  if(dryRun){console.log(JSON.stringify({count:items.length,first:items[0],warnings},null,1));return;}
  const columns=Object.keys(items[0]);
  const db=await mysql.createConnection(readConfig());
  try{
    await db.beginTransaction();
    const [dash]=await db.query('SELECT id,name,code FROM dash_projects WHERE id=? OR LOWER(code)=LOWER(?)',[project,project]);
    if(dash.length!==1)throw new Error(`No single Dash project matches "${project}". Use the project code shown on the home page.`);
    const {id:projectId,name,code}=dash[0];
    await db.execute('INSERT IGNORE INTO tracker_projects (id,code,name) VALUES (?,?,?)',[projectId,code,name]);
    const [[{count}]]=await db.query(`SELECT COUNT(*) AS count FROM ${table} WHERE project_id=?`,[projectId]);
    if(count&&!replace)throw new Error(`Project ${code} already has ${count} ${label}. Re-run with --replace to overwrite them.`);
    await db.execute(`DELETE FROM ${table} WHERE project_id=?`,[projectId]);
    for(const [position,item] of items.entries())
      await db.execute(`INSERT INTO ${table} (id,project_id,position,${columns.join(',')}) VALUES (?,?,?,${columns.map(()=>'?').join(',')})`,[randomUUID(),projectId,position,...columns.map(c=>item[c])]);
    await db.commit();
    for(const w of warnings)console.warn(w);
    console.log(`Imported ${items.length} ${label} into ${name} (${code})${summary?`: ${summary}`:''}.`);
  }catch(error){
    await db.rollback();
    console.error(error.code==='ER_NO_SUCH_TABLE'?`The ${table} table is missing. Run "npm run db:setup" first.`:error.message);
    process.exitCode=1;
  }finally{await db.end();}
}

// One-off: "Third Fix" is no longer used. Moves every TDS and procurement item on "Third Fix" to "Last Fix".
// Safe to run again (does nothing once no row has "Third Fix"). Run: node backend/trackers/fix-third-to-last.mjs
import mysql from 'mysql2/promise';
import {readConfig} from '../mysql/config.mjs';

const db=await mysql.createConnection(readConfig());
try{
  await db.beginTransaction();
  for(const table of ['tracker_tds_items','tracker_procurement_items']){
    const [r]=await db.query(`UPDATE ${table} SET installation_priority='Last Fix',version=version+1 WHERE installation_priority='Third Fix'`);
    console.log(`${table}: ${r.affectedRows} item(s) moved from Third Fix to Last Fix`);
  }
  await db.commit();
}catch(e){await db.rollback();throw e;}finally{await db.end();}

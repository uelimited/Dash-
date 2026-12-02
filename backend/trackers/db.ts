import mysql, {type Pool} from 'mysql2/promise';
import {readConfig} from '../mysql/config.mjs';

// Separate pool for trackers; dates come back as 'YYYY-MM-DD' strings, not JS Dates.
const store=globalThis as typeof globalThis & {dashTrackerPool?:Pool};
export function trackerPool(){
  return store.dashTrackerPool??=mysql.createPool({...readConfig(),dateStrings:true,connectionLimit:5,waitForConnections:true,queueLimit:30});
}

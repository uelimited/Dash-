// Writes the structure of the live MySQL database (no data) to backend/mysql/database-schema.sql:
// every table, view, trigger and stored routine, exactly as MySQL reports it.
// Run from the repo root: npm run db:schema
// schema.sql stays the setup script; this file is the snapshot of what the database actually holds.
import mysql from 'mysql2/promise';
import {writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {readConfig} from './config.mjs';

const out=fileURLToPath(new URL('database-schema.sql',import.meta.url));
const connection=await mysql.createConnection(readConfig(fileURLToPath(new URL('.env',import.meta.url))));
// Account names and row counters are left out: they describe one server, not the schema.
const clean=sql=>sql.replace(/\s+DEFINER\s*=\s*`[^`]*`@`[^`]*`/g,'').replace(/\s+AUTO_INCREMENT=\d+/g,'');
const value=(row,key)=>row[Object.keys(row).find(k=>k.toLowerCase()===key.toLowerCase())];
try{
  const [[{version}]]=await connection.query('SELECT VERSION() AS version');
  const [objects]=await connection.query('SELECT TABLE_NAME AS name, TABLE_TYPE AS type FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() ORDER BY TABLE_NAME');
  const tables=objects.filter(o=>o.type==='BASE TABLE'),views=objects.filter(o=>o.type==='VIEW');
  const [triggers]=await connection.query('SELECT TRIGGER_NAME AS name FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA=DATABASE() ORDER BY TRIGGER_NAME');
  const [routines]=await connection.query('SELECT ROUTINE_NAME AS name, ROUTINE_TYPE AS type FROM information_schema.ROUTINES WHERE ROUTINE_SCHEMA=DATABASE() ORDER BY ROUTINE_TYPE, ROUTINE_NAME');
  const sections=[];
  for(const {name} of tables){
    const [[row]]=await connection.query(`SHOW CREATE TABLE \`${name}\``);
    sections.push(`-- Table: ${name}\n${clean(value(row,'Create Table')).replace(/^CREATE TABLE /,'CREATE TABLE IF NOT EXISTS ')};`);
  }
  for(const {name} of views){
    const [[row]]=await connection.query(`SHOW CREATE VIEW \`${name}\``);
    sections.push(`-- View: ${name}\n${clean(value(row,'Create View')).replace(/^CREATE /,'CREATE OR REPLACE ')};`);
  }
  for(const {name} of triggers){
    const [[row]]=await connection.query(`SHOW CREATE TRIGGER \`${name}\``);
    sections.push(`-- Trigger: ${name}\nDELIMITER $$\n${clean(value(row,'SQL Original Statement'))}$$\nDELIMITER ;`);
  }
  for(const {name,type} of routines){
    const kind=type==='FUNCTION'?'Function':'Procedure';
    const [[row]]=await connection.query(`SHOW CREATE ${type} \`${name}\``);
    const body=value(row,`Create ${kind}`);
    sections.push(body?`-- ${kind}: ${name}\nDELIMITER $$\n${clean(body)}$$\nDELIMITER ;`:`-- ${kind}: ${name} (definition not readable with this account)`);
  }
  const header=[
    '-- Dash database structure: exported from the live MySQL database. Structure only, no data.',
    `-- Exported ${new Date().toISOString().slice(0,10)} from MySQL ${version}: ${tables.length} tables, ${views.length} views, ${triggers.length} triggers, ${routines.length} routines.`,
    '-- Regenerate with: npm run db:schema',
    '-- Safe on an empty database: tables use CREATE TABLE IF NOT EXISTS, so existing tables and data are never dropped.',
  ].join('\n');
  await writeFile(out,`${header}\n\nSET NAMES utf8mb4;\nSET FOREIGN_KEY_CHECKS=0;\n\n${sections.join('\n\n')}\n\nSET FOREIGN_KEY_CHECKS=1;\n`);
  console.log(`Wrote ${tables.length} tables, ${views.length} views, ${triggers.length} triggers and ${routines.length} routines to backend/mysql/database-schema.sql`);
}catch(error){console.error(`Schema export failed: ${error.code||error.message}`);process.exitCode=1;}
finally{await connection.end();}

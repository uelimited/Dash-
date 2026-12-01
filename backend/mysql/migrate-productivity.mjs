import { readFile } from 'node:fs/promises';
import { createConnection } from 'mysql2/promise';
import { readConfig } from './config.mjs';
import { collectLegacyProductivity } from './productivity-migration.mjs';

const db = await createConnection(readConfig());
try {
  const schema = (await readFile(new URL('schema.sql', import.meta.url), 'utf8')).split(';')
    .find(statement => statement.includes('CREATE TABLE IF NOT EXISTS dash_productivity'));
  if (!schema) throw new Error('Productivity schema is missing.');
  await db.query(schema);
  await db.beginTransaction();
  await db.query('SELECT version FROM dash_workspace WHERE id=1 FOR UPDATE');
  const [rows] = await db.query("SELECT p.id, p.name, r.record_data FROM dash_projects p JOIN dash_records r ON r.project_id=p.id WHERE r.register_name='productivity' ORDER BY p.position,r.position");
  const projects = new Map();
  for (const row of rows) {
    const project = projects.get(row.id) ?? { id: row.id, name: row.name, productivity: [] };
    project.productivity.push(typeof row.record_data === 'string' ? JSON.parse(row.record_data) : row.record_data);
    projects.set(row.id, project);
  }
  const records = collectLegacyProductivity([...projects.values()]);
  if (records.some(record => record.kind === 'entry' && !record.personId)) throw new Error('A legacy productivity entry has no person.');
  for (const record of records) {
    await db.execute('INSERT INTO dash_productivity (id,record_data) VALUES (?,?) ON DUPLICATE KEY UPDATE id=VALUES(id)', [record.id, JSON.stringify(record)]);
  }
  if (records.length) await db.query('UPDATE dash_workspace SET version=version+1 WHERE id=1');
  await db.commit();
  console.log(`Copied ${rows.length} project productivity records into ${records.length} workspace records.`);
} catch (error) {
  await db.rollback();
  throw error;
} finally {
  await db.end();
}

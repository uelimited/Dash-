import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const file = process.env.DASH_SQLITE_PATH || fileURLToPath(new URL('../dash.sqlite', import.meta.url));
const db = new DatabaseSync(file, { readOnly: true });
try {
  assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
  assert.equal(db.prepare('PRAGMA foreign_key_check').all().length, 0);
  const state = db.prepare('SELECT version, initialized FROM dash_workspace WHERE id = 1').get();
  assert.ok(state);
  console.log('SQLite integrity and foreign key checks passed.');
  console.log({ ...state, projects: db.prepare('SELECT count(*) AS count FROM dash_projects').get().count });
} finally {
  db.close();
}

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

function openDatabase() {
  const cwd = process.cwd();
  const root = path.basename(cwd) === 'frontend' ? path.dirname(cwd) : cwd;
  const file = process.env.DASH_SQLITE_PATH || path.join(root, 'backend', 'dash.sqlite');
  const db = new DatabaseSync(file);
  try {
    db.exec('PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON');
    if (!db.prepare("SELECT 1 FROM sqlite_schema WHERE name = 'dash_workspace'").get()) {
      const schema = readFileSync(path.join(root, 'backend', 'sqlite', 'schema.sql'), 'utf8');
      db.exec('BEGIN IMMEDIATE');
      db.exec(schema);
      db.exec('COMMIT');
    }
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}

export function transaction<T>(write: boolean, operation: (db: DatabaseSync) => T): T {
  const db = openDatabase();
  try {
    db.exec(write ? 'BEGIN IMMEDIATE' : 'BEGIN');
    try {
      const result = operation(db);
      db.exec('COMMIT');
      return result;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  } finally {
    db.close();
  }
}

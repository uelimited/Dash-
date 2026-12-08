import sqlite3
from contextlib import closing

from database import database_path, transaction
from postgres import storage_mode

if storage_mode() == 'supabase':
    with transaction() as db:
        state = db.execute('SELECT version, initialized FROM dash_workspace WHERE id=1').fetchone()
        if not state or not state['initialized']:
            raise SystemExit('Supabase is connected, but the workspace is not initialized.')
        projects = db.execute('SELECT COUNT(*) AS total FROM dash_projects').fetchone()['total']
        print(f"Supabase workspace version {state['version']}, {projects} projects.")
else:
    with closing(sqlite3.connect(database_path().resolve().as_uri() + '?mode=ro', uri=True)) as db:
        assert db.execute('PRAGMA integrity_check').fetchone()[0] == 'ok'
        assert not db.execute('PRAGMA foreign_key_check').fetchall()
        version, initialized = db.execute('SELECT version, initialized FROM dash_workspace WHERE id=1').fetchone()
        projects = db.execute('SELECT COUNT(*) FROM dash_projects').fetchone()[0]
        print(f'SQLite integrity and foreign keys OK. Version {version}, initialized={bool(initialized)}, {projects} projects.')

import json
import sqlite3
from contextlib import contextmanager, nullcontext
from pathlib import Path

from postgres import postgres_transaction, setting, storage_mode

ROOT = Path(__file__).resolve().parent.parent
REGISTERS = ('items', 'design', 'fronts', 'milestones', 'expenses', 'bills', 'recurring', 'history', 'stock', 'monthly', 'wms')


def database_path():
    configured = setting('DASH_SQLITE_PATH')
    return ROOT / (configured or 'Database/dash.sqlite')


def encode(value):
    return json.dumps(value, ensure_ascii=False, allow_nan=False, separators=(',', ':'))


def decode(value):
    return json.loads(value) if isinstance(value, str) else value


@contextmanager
def transaction(write=False):
    if storage_mode() == 'supabase':
        with postgres_transaction(write) as db:
            yield db
        return
    path = database_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(path, timeout=5, isolation_level=None)
    db.row_factory = sqlite3.Row
    try:
        db.execute('PRAGMA foreign_keys = ON')
        if db.execute("SELECT 1 FROM sqlite_schema WHERE name='dash_workspace'").fetchone() is None:
            schema = (ROOT / 'Database/schema.sql').read_text(encoding='utf-8')
            db.executescript(f'BEGIN IMMEDIATE;\n{schema}\nCOMMIT;')
        db.execute('BEGIN IMMEDIATE' if write else 'BEGIN')
        yield db
        db.commit()
    finally:
        db.close()


def read_workspace(db):
    placeholders = ','.join('?' for _ in REGISTERS)
    sql = (f'SELECT project_id, register_name, record_data FROM dash_records WHERE register_name IN ({placeholders}) '
           'ORDER BY project_id, register_name, position')
    batch = db.connection.pipeline() if getattr(db, 'storage', None) == 'supabase' else nullcontext()
    with batch:
        state_cursor = db.execute('SELECT version, initialized FROM dash_workspace WHERE id=1')
        projects_cursor = db.execute('SELECT details FROM dash_projects ORDER BY position')
        records_cursor = db.execute(sql, REGISTERS)
        productivity_cursor = db.execute('SELECT record_data FROM dash_productivity ORDER BY id')
    state = state_cursor.fetchone()
    projects = []
    for row in projects_cursor:
        project = decode(row['details'])
        project.update({key: [] for key in REGISTERS})
        projects.append(project)
    index = {project['id']: project for project in projects}
    for row in records_cursor:
        index[row['project_id']][row['register_name']].append(decode(row['record_data']))
    productivity = [decode(row['record_data']) for row in productivity_cursor]
    return {'workspace': {'projects': projects, 'productivity': productivity}, 'version': state['version'],
            'initialized': bool(state['initialized']), 'storage': getattr(db, 'storage', 'sqlite')}


def save_workspace(db, before, after):
    old = {project['id']: (i, project) for i, project in enumerate(before['projects'])}
    new_ids = {project['id'] for project in after['projects']}
    db.executemany('DELETE FROM dash_projects WHERE id=?', [(item,) for item in old.keys() - new_ids])
    for position, project in enumerate(after['projects']):
        project_id = project['id']
        previous_position, previous = old.get(project_id, (-1, {}))
        if previous_position == position and previous == project:
            continue
        details = {key: value for key, value in project.items() if key not in REGISTERS}
        db.execute('''INSERT INTO dash_projects (id, position, name, code, details) VALUES (?,?,?,?,?)
            ON CONFLICT(id) DO UPDATE SET position=excluded.position, name=excluded.name,
            code=excluded.code, details=excluded.details''',
                   (project_id, position, project['name'], project['code'], encode(details)))
        for register in REGISTERS:
            if previous.get(register, []) == project.get(register, []):
                continue
            db.execute('DELETE FROM dash_records WHERE project_id=? AND register_name=?', (project_id, register))
            db.executemany('INSERT INTO dash_records (project_id,register_name,id,position,record_data) VALUES (?,?,?,?,?)',
                           [(project_id, register, row['id'], i, encode(row)) for i, row in enumerate(project.get(register, []))])

    old_people = {row['id']: row for row in before['productivity']}
    new_people = {row['id']: row for row in after['productivity']}
    removed = old_people.keys() - new_people.keys()
    db.executemany('DELETE FROM dash_productivity WHERE id=?', [(item,) for item in removed])
    if removed:
        remove_legacy_people(db, removed)
    db.executemany('''INSERT INTO dash_productivity (id, record_data) VALUES (?,?)
        ON CONFLICT(id) DO UPDATE SET record_data=excluded.record_data''',
                   [(key, encode(row)) for key, row in new_people.items() if old_people.get(key) != row])


def remove_legacy_people(db, removed):
    import hashlib

    rows = [(row['project_id'], row['id'], decode(row['record_data'])) for row in db.execute(
        "SELECT project_id,id,record_data FROM dash_records WHERE register_name='productivity'")]
    owners = set()
    for project_id, row_id, row in rows:
        if row.get('kind') == 'person':
            key = encode([row['team'], row['name'].strip().lower(), bool(row.get('sample'))])
            person_id = 'legacy-' + hashlib.sha256(encode(['person', key]).encode()).hexdigest()
            if person_id in removed:
                owners.add((project_id, row_id))
    db.executemany("DELETE FROM dash_records WHERE project_id=? AND register_name='productivity' AND id=?",
                   [(project_id, row_id) for project_id, row_id, row in rows
                    if (project_id, row.get('personId') if row.get('kind') == 'entry' else row_id) in owners])

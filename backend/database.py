import json
from pathlib import Path

from postgres import postgres_quick_read, postgres_transaction as transaction
from timing import timed

ROOT = Path(__file__).resolve().parent.parent
REGISTERS = ('items', 'design', 'fronts', 'milestones', 'expenses', 'bills', 'recurring', 'history', 'stock', 'monthly', 'wms')


def encode(value):
    return json.dumps(value, ensure_ascii=False, allow_nan=False, separators=(',', ':'))


def decode(value):
    return json.loads(value) if isinstance(value, str) else value


def read_workspace(db):
    placeholders = ','.join('?' for _ in REGISTERS)
    sql = (f'SELECT project_id, register_name, record_data FROM dash_records WHERE register_name IN ({placeholders}) '
           'ORDER BY project_id, register_name, position')
    with timed('db.read_workspace.query') as query_info:
        # The three small queries share one round trip. The large records query (~3 MB) is streamed row
        # by row, so the stall timer only fires on silence, not on a slow but steady download.
        with db.pipeline():
            state_cursor = db.execute('SELECT version, initialized FROM dash_workspace WHERE id=1')
            projects_cursor = db.execute('SELECT details FROM dash_projects ORDER BY position')
            productivity_cursor = db.execute('SELECT record_data FROM dash_productivity ORDER BY id')
        state = state_cursor.fetchone()
        project_rows = projects_cursor.fetchall()
        productivity_rows = productivity_cursor.fetchall()
        record_rows = list(db.stream(sql, REGISTERS))
        query_info.update(projects=len(project_rows), records=len(record_rows), productivity=len(productivity_rows))
    with timed('db.read_workspace.parse'):
        projects = []
        for row in project_rows:
            project = decode(row['details'])
            project.update({key: [] for key in REGISTERS})
            projects.append(project)
        index = {project['id']: project for project in projects}
        for row in record_rows:
            index[row['project_id']][row['register_name']].append(decode(row['record_data']))
        productivity = [decode(row['record_data']) for row in productivity_rows]
    return {'workspace': {'projects': projects, 'productivity': productivity}, 'version': state['version'],
            'initialized': bool(state['initialized']), 'storage': 'supabase'}


def _fingerprint_sql(registers):
    placeholders = ','.join('?' for _ in registers)
    return f"""SELECT md5(p.details) || ':' || coalesce((
                   SELECT md5(string_agg(r.register_name || '|' || r.id || '|' || r.position || '|' || md5(r.record_data),
                                         ',' ORDER BY r.register_name, r.position, r.id))
                   FROM dash_records r WHERE r.project_id = p.id AND r.register_name IN ({placeholders})), '') AS fingerprint
               FROM dash_projects p WHERE p.id = ?"""


def project_fingerprint(db, project_id, registers):
    """Return a hash of one project's details and the named registers, or None if the project is missing.

    Postgres computes the hash, so only ~70 bytes cross the network (a project's rows can be over 1 MB).
    It changes only when this project's stored data changes; edits to other projects leave it alone,
    which makes it a safe cache key without a schema change.
    """
    with timed('db.project_fingerprint', project=project_id):
        row = db.execute(_fingerprint_sql(registers), (*registers, project_id)).fetchone()
    return row['fingerprint'] if row else None


def quick_project_fingerprint(project_id, registers):
    """Same as project_fingerprint, but in a single round trip with no explicit transaction (for cache checks)."""
    with timed('db.quick_project_fingerprint', project=project_id):
        rows = postgres_quick_read(_fingerprint_sql(registers), (*registers, project_id))
    return rows[0]['fingerprint'] if rows else None


def read_project(db, project_id, registers):
    """Read one project with only the named registers, shaped like a project in the full workspace.

    Registers that were not requested are present but empty. Returns None if the project is missing.
    """
    placeholders = ','.join('?' for _ in registers)
    with timed('db.read_project.query', project=project_id) as info:
        project_row = db.execute('SELECT details FROM dash_projects WHERE id=?', (project_id,)).fetchone()
        if project_row is None:
            return None
        # Streamed row by row so the stall timer restarts as data arrives (a project can be over 1 MB).
        record_rows = list(db.stream(
            f'SELECT register_name, record_data FROM dash_records '
            f'WHERE project_id=? AND register_name IN ({placeholders}) ORDER BY register_name, position, id',
            (project_id, *registers)))
        info['records'] = len(record_rows)
    with timed('db.read_project.parse'):
        project = decode(project_row['details'])
        project.update({key: [] for key in REGISTERS})
        for row in record_rows:
            project[row['register_name']].append(decode(row['record_data']))
    return project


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

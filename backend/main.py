import argparse
import base64
import hashlib
import json
import logging
import os
import re
import time
from contextlib import ExitStack
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from threading import Lock, Thread
from urllib.parse import parse_qs, quote, urlsplit

import domain_worker
from database import (ROOT, decode, encode, project_fingerprint, quick_project_fingerprint, read_project, read_workspace,
                      save_workspace, transaction)
from postgres import ConnectionLost, postgres_pool, postgres_quick_read
from drawing_files import DrawingFileError, drawing_file_request
from project_documents import DocumentError, MAX_DOCUMENT, document_request
from timing import record, timed

XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
MAX_JSON = 20 * 1024 * 1024
MAX_WORKBOOK = 5 * 1024 * 1024
_workspace_snapshot = None
_workspace_snapshot_lock = Lock()
_tracker_snapshots = {}
_tracker_snapshot_lock = Lock()


class RequestError(Exception):
    def __init__(self, message, status=400):
        super().__init__(message)
        self.status = status


def rules(action, **payload):
    # Reuse the same register validation and spreadsheet parsing used by the frontend.
    # The worker receives values only. It has no HTTP or database responsibilities.
    # It is a long-lived Node process (see domain_worker.py), so no start-up cost per call.
    with timed('rules', action=action) as info:
        output = domain_worker.call({'action': action, **payload})
        info['failed'] = 'error' in output
    if 'error' in output:
        raise RequestError(output['error'], output['status'])
    return output['result']


def remember_workspace(snapshot):
    global _workspace_snapshot
    with _workspace_snapshot_lock:
        if _workspace_snapshot is None or _workspace_snapshot['version'] <= snapshot['version']:
            _workspace_snapshot = snapshot
    return snapshot


def read_current_workspace(db, known_version):
    with _workspace_snapshot_lock:
        cached = _workspace_snapshot
    if cached is not None or known_version is not None:
        current = db.execute('SELECT version FROM dash_workspace WHERE id=1').fetchone()['version']
        if current == known_version:
            return None
        if cached is not None and cached['version'] == current:
            return cached
    return remember_workspace(read_workspace(db))


def warm_workspace():
    try:
        # Start the Node workers and load their modules while the workspace is read from the database.
        Thread(target=domain_worker.warm_up, daemon=True).start()
        workspace_request('GET')
    except Exception as error:
        logging.warning('Dash workspace warmup failed (%s)', getattr(error, 'sqlstate', None) or type(error).__name__)


def workspace_request(method, payload=None, known_version=None, initial=False):
    if method == 'GET' and initial:
        with _workspace_snapshot_lock:
            if _workspace_snapshot is not None:
                return _workspace_snapshot
    if method == 'GET':
        with _workspace_snapshot_lock:
            cached = _workspace_snapshot
        if cached is not None or known_version is not None:
            # The browser polls every ~15 s. Checking the version is a single statement, so it runs in one
            # round trip instead of a full transaction (begin, query, commit).
            current = postgres_quick_read('SELECT version FROM dash_workspace WHERE id=1')[0]['version']
            if current == known_version:
                return None
            if cached is not None and cached['version'] == current:
                return cached
    with transaction(method != 'GET') as db:
        if method == 'GET':
            return read_current_workspace(db, known_version)
        state = read_workspace(db)
        updated = rules('workspace', method=method, input=payload, saved=state)
        save_workspace(db, state['workspace'], updated)
        version = state['version'] + 1
        db.execute('UPDATE dash_workspace SET version=?, initialized=1 WHERE id=1', (version,))
        saved = {'workspace': updated, 'version': version, 'initialized': True, 'storage': state['storage']}
    return remember_workspace(saved)


# Which stored register each tracker reads (see shivam-trackers.ts: items / design / wms).
TRACKER_REGISTER = {'tds': 'items', 'procurement': 'items', 'drawing': 'design', 'wms': 'wms'}


def tracker_read(kind, project_id):
    """Serve a tracker GET from one project's rows only, cached per project.

    The cache key is a fingerprint of this project's stored rows, computed by Postgres. A cache hit
    therefore transfers a few bytes instead of the project's rows, and edits to other projects never
    invalidate it.
    """
    key = (kind, project_id)
    registers = (TRACKER_REGISTER[kind],)
    with _tracker_snapshot_lock:
        cached = _tracker_snapshots.get(key)
    if cached is not None:
        # Cache check in a single round trip; no transaction needed for one statement.
        fingerprint = quick_project_fingerprint(project_id, registers)
        if fingerprint is None:
            raise RequestError('Project not found.', 404)
        if cached[0] == fingerprint:
            record('tracker.cache', time.perf_counter(), kind=kind, hit=True)
            return cached[1]
    # Miss: one read-only REPEATABLE READ transaction, so the fingerprint and the rows come from the same snapshot.
    with transaction() as db:
        fingerprint = project_fingerprint(db, project_id, registers)
        if fingerprint is None:
            raise RequestError('Project not found.', 404)
        project = read_project(db, project_id, registers)
    if project is None:
        raise RequestError('Project not found.', 404)
    response = rules('shivam-tracker', workspace={'projects': [project], 'productivity': []}, kind=kind,
                     projectId=project_id, method='GET', input=None)['response']
    with _tracker_snapshot_lock:
        if key not in _tracker_snapshots and len(_tracker_snapshots) >= 64:
            _tracker_snapshots.pop(next(iter(_tracker_snapshots)))
        _tracker_snapshots[key] = (fingerprint, response)
    return response


def shivam_tracker_request(kind, project_id, method, payload=None):
    if method == 'GET':
        return tracker_read(kind, project_id)
    with transaction(True) as db:
        state = read_workspace(db)
        result = rules('shivam-tracker', workspace=state['workspace'], kind=kind, projectId=project_id,
                       method=method, input=payload)
        workspace = result['workspace']
        save_workspace(db, state['workspace'], workspace)
        version = state['version'] + 1
        db.execute('UPDATE dash_workspace SET version=? WHERE id=1', (version,))
        saved = {**state, 'workspace': workspace, 'version': version}
    return {**result['response'], 'saved': remember_workspace(saved)}


def workbook_request(project_id, filename, workbook, version, selection, expected_digest):
    digest = hashlib.sha256(workbook).hexdigest()
    if expected_digest and digest != expected_digest:
        raise RequestError('The file changed. Preview it again.', 409)
    applying = version is not None
    with transaction() as db:
        state = read_workspace(db)
    if applying and version != state['version']:
        raise RequestError('The workspace changed after your preview. Run the preview again.', 409)
    content = base64.b64encode(workbook).decode('ascii')
    result = rules('workbook', saved=state, projectId=project_id, filename=filename, base64=content, selection=selection)
    if not applying:
        return {**result, 'digest': digest, 'version': state['version']}

    with transaction(True) as db:
        current = db.execute('SELECT version FROM dash_workspace WHERE id=1').fetchone()['version']
        if current != version:
            raise RequestError('The workspace changed after your preview. Run the preview again.', 409)
        entry = result['entry']
        updated = result['workspace']
        save_workspace(db, state['workspace'], updated)
        db.execute("INSERT INTO dash_records (project_id,register_name,id,position,record_data) VALUES (?,'tds-import',?,0,?)",
                   (project_id, entry['id'], encode({'entry': entry, 'base64': content})))
        db.execute('UPDATE dash_workspace SET version=? WHERE id=1', (version + 1,))
        saved = {**state, 'workspace': updated, 'version': version + 1}
    return {'entry': entry, 'saved': remember_workspace(saved)}


class Handler(BaseHTTPRequestHandler):
    def setup(self):
        super().setup()
        self.connection.settimeout(50)

    def send_data(self, status, data, content_type='application/json; charset=utf-8', headers=None):
        # One line per request: total server time and response size (compare with the browser's network tab).
        record(f'{self.command} {urlsplit(self.path).path}', getattr(self, '_started', time.perf_counter()),
               status=status, bytes=len(data))
        self.send_response(status)
        self.send_header('Content-Type', content_type)
        self.send_header('Content-Length', str(len(data)))
        self.send_header('Cache-Control', 'private, no-store')
        self.send_header('X-Content-Type-Options', 'nosniff')
        for key, value in (headers or {}).items():
            self.send_header(key, value)
        self.end_headers()
        self.wfile.write(data)

    def send_json(self, status, value):
        self.send_data(status, encode(value).encode('utf-8'))

    def read_body(self, maximum):
        try:
            size = int(self.headers.get('Content-Length', ''))
        except ValueError:
            raise RequestError('Missing request body.', 400) from None
        if size < 1:
            raise RequestError('Missing request body.')
        if size > maximum:
            raise RequestError(f'Request is larger than {maximum // (1024 * 1024)} MB.', 413)
        body = self.rfile.read(size)
        if len(body) != size:
            raise RequestError('Incomplete request body.')
        return body

    def request_route(self):
        port = self.server.server_port
        request_host = self.headers.get('Host')
        if (request_host not in {f'127.0.0.1:{port}', f'localhost:{port}'}
                or self.headers.get('Sec-Fetch-Site') == 'cross-site'
                or self.headers.get('Origin') not in (None, f'http://{request_host}')):
            raise RequestError('Request origin is not allowed.', 403)
        return urlsplit(self.path)

    def handle_api(self):
        self._started = time.perf_counter()
        # A GET that loses its database connection mid-request is run once more on a fresh connection.
        # Reads have no side effects and GET bodies are never read, so the retry is safe. Writes are not
        # retried: the server may already have committed them.
        if self.command == 'GET':
            try:
                self.handle_api_once(retry_lost=True)
                return
            except ConnectionLost:
                logging.warning('Dash database connection lost during GET %s; retrying once', urlsplit(self.path).path)
        self.handle_api_once(retry_lost=False)

    def handle_api_once(self, retry_lost):
        try:
            route = self.request_route()
            if route.path == '/health' and self.command == 'GET':
                self.send_json(200, {'backend': 'python'})
                return
            if self.command != 'GET' and self.headers.get('X-Dash-Request') != '1':
                raise RequestError('Invalid request.', 403)
            if route.path == '/api/workspace':
                payload = None
                if self.command != 'GET':
                    if self.headers.get_content_type() != 'application/json':
                        raise RequestError('Invalid request.', 403)
                    payload = json.loads(self.read_body(MAX_JSON))
                query = parse_qs(route.query)
                version = query.get('version', [''])[0]
                known_version = int(version) if re.fullmatch(r'[0-9]{1,16}', version) else None
                result = workspace_request(self.command, payload, known_version)
                if result is None:
                    self.send_data(304, b'')
                else:
                    self.send_json(200, result)
            elif route.path == '/api/employee-directory' and self.command == 'GET':
                term = parse_qs(route.query).get('q', [''])[0].strip().lower()
                if term:
                    if not 2 <= len(term) <= 254:
                        self.send_json(200, {'people': []})
                        return
                    with transaction() as db:
                        rows = db.execute('''
                            SELECT email, display_name FROM employee_directory
                            WHERE strpos(lower(display_name), ?) > 0 OR strpos(lower(email), ?) > 0
                            ORDER BY CASE WHEN lower(email) = ? THEN 0
                                          WHEN strpos(lower(display_name), ?) = 1 OR strpos(lower(email), ?) = 1 THEN 1
                                          ELSE 2 END, lower(display_name), email
                            LIMIT 8
                        ''', (term,) * 5).fetchall()
                    self.send_json(200, {'people': [dict(row) for row in rows]})
                    return
                email = parse_qs(route.query).get('email', [''])[0].strip().lower()
                if len(email) > 254 or not re.fullmatch(r'[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}', email):
                    raise RequestError('Enter a valid work email.')
                with transaction() as db:
                    row = db.execute('SELECT email, display_name FROM employee_directory WHERE email=?', (email,)).fetchone()
                self.send_json(200, {'person': dict(row) if row else None})
            elif route.path == '/api/drawing-files' and self.command in ('GET', 'POST'):
                query = parse_qs(route.query)
                project, drawing, file_id, action = [query.get(key, [''])[0] for key in ('project', 'drawing', 'file', 'action')]
                if self.command == 'POST' and self.headers.get_content_type() != 'application/json':
                    raise RequestError('Expected JSON.')
                data = json.loads(self.read_body(8192)) if self.command == 'POST' else None
                self.send_json(200, drawing_file_request(self.command, project, drawing, file_id, action, data))
            elif route.path == '/api/project-documents' and self.command in ('GET', 'POST', 'DELETE'):
                self.documents_api(parse_qs(route.query))
            elif re.fullmatch(r'/api/trackers/(tds|procurement|drawing|wms)', route.path):
                kind = route.path.rsplit('/', 1)[1]
                project_id = parse_qs(route.query).get('project', [''])[0]
                if not project_id or len(project_id) > 191:
                    raise RequestError('Select a project.')
                payload = None
                if self.command != 'GET':
                    if self.headers.get_content_type() != 'application/json':
                        raise RequestError('Invalid request.', 403)
                    payload = json.loads(self.read_body(MAX_JSON))
                self.send_json(200, shivam_tracker_request(kind, project_id, self.command, payload))
            elif route.path == '/api/tds-import' and self.command in ('GET', 'POST'):
                self.workbook_api(parse_qs(route.query))
            else:
                raise RequestError('Not found.', 404)
        except (RequestError, DocumentError, DrawingFileError) as error:
            self.send_json(error.status, {'error': str(error)})
        except (UnicodeError, json.JSONDecodeError):
            self.send_json(400, {'error': 'The request contains invalid JSON.'})
        except (BrokenPipeError, ConnectionResetError):
            pass
        except ConnectionLost:
            if retry_lost:
                raise
            logging.error('Dash backend request failed (database connection lost)')
            self.send_json(503, {'error': 'Project records are temporarily unavailable. Please try again.'})
        except Exception as error:
            logging.error('Dash backend request failed (%s)', getattr(error, 'sqlstate', None) or type(error).__name__)
            self.send_json(503, {'error': 'Project records are temporarily unavailable. Please try again.'})

    def documents_api(self, query):
        project = query.get('project', [''])[0]
        document_id = query.get('file', [''])[0]
        filename = query.get('name', [''])[0]
        if self.command == 'DELETE' and not document_id:
            raise RequestError('Select a document to delete.')
        content = self.read_body(MAX_DOCUMENT) if self.command == 'POST' else None
        result = document_request(self.command, project, document_id, filename, content,
                                  query.get('folder', [''])[0], query.get('discipline', [''])[0])
        if self.command == 'GET' and document_id:
            entry, data = result
            self.send_data(200, data, 'application/octet-stream',
                           {'Content-Disposition': "attachment; filename*=UTF-8''" + quote(entry['name'], safe='')})
        else:
            self.send_json(201 if self.command == 'POST' else 200, result)

    def workbook_api(self, query):
        project = query.get('project', [''])[0]
        if not project or len(project) > 191:
            raise RequestError('Select a project.')
        if self.command == 'GET':
            file_id = query.get('file', [''])[0]
            with transaction() as db:
                if not file_id:
                    # Dash stores data only in Supabase Postgres. (The old SQLite json_extract branch was always
                    # chosen here, because the database object has no 'storage' attribute, so this list failed.)
                    # Only the small 'entry' part is returned; the stored workbook (base64) stays on the server.
                    rows = db.execute("""SELECT record_data::jsonb->'entry' AS entry FROM dash_records
                        WHERE project_id=? AND register_name='tds-import'
                        ORDER BY record_data::jsonb->'entry'->>'importedAt' DESC, id DESC""", (project,))
                    result = [decode(row['entry']) for row in rows]
                else:
                    # One row holding a whole stored workbook: not stall-timed (see project_documents.py).
                    row = db.execute("SELECT record_data FROM dash_records WHERE project_id=? AND register_name='tds-import' AND id=?",
                                     (project, file_id), watch=False).fetchone()
                    if not row:
                        raise RequestError('Workbook not found.', 404)
                    archive = decode(row['record_data'])
            if not file_id:
                self.send_json(200, result)
            else:
                filename = quote(archive['entry']['filename'], safe='')
                self.send_data(200, base64.b64decode(archive['base64']), XLSX,
                               {'Content-Disposition': "attachment; filename*=UTF-8''" + filename})
            return
        if self.headers.get_content_type() != XLSX:
            raise RequestError('Upload a .xlsx workbook.', 415)
        filename = query.get('name', [''])[0]
        if not re.fullmatch(r'[^/\\\x00-\x1f\x7f-\x9f]{1,200}\.xlsx', filename, re.IGNORECASE):
            raise RequestError('Choose a valid .xlsx filename.')
        digest = self.headers.get('X-Dash-Preview-Digest')
        selection = self.headers.get('X-Dash-Preview-Selection')
        version = self.headers.get('X-Dash-Preview-Version')
        if any(value is not None for value in (digest, selection, version)):
            if not re.fullmatch('[0-9a-fA-F]{64}', digest or '') or not re.fullmatch('[01]{1,3000}', selection or '') or not re.fullmatch('[0-9]{1,16}', version or ''):
                raise RequestError('Preview the workbook before applying it.')
        result = workbook_request(project, filename, self.read_body(MAX_WORKBOOK), int(version) if version is not None else None, selection, digest)
        self.send_json(200, result)

    do_GET = do_POST = do_PUT = do_PATCH = do_DELETE = handle_api


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description='Local Python backend for Dash')
    parser.add_argument('--port', type=int, default=int(os.environ.get('DASH_BACKEND_PORT', 3300)))
    args = parser.parse_args()
    with ExitStack() as stack:
        try:
            stack.enter_context(postgres_pool())
            with transaction() as db:
                state = db.execute('SELECT initialized FROM dash_workspace WHERE id=1').fetchone()
                if not state:
                    raise RuntimeError('Workspace schema is missing its state row.')
        except Exception as error:
            code = getattr(error, 'sqlstate', None) or type(error).__name__
            raise SystemExit(f'Supabase startup check failed ({code}). Verify SUPABASE_DB_URL and the Dash schema.') from None
        server = stack.enter_context(ThreadingHTTPServer(('127.0.0.1', args.port), Handler))
        Thread(target=warm_workspace, daemon=True).start()
        print(f'Dash Python API listening on http://127.0.0.1:{server.server_port}', flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass

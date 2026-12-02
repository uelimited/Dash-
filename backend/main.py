import argparse
import base64
import hashlib
import json
import logging
import os
import re
import subprocess
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, quote, urlsplit

from database import ROOT, encode, read_workspace, save_workspace, transaction

XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
MAX_JSON = 20 * 1024 * 1024
MAX_WORKBOOK = 5 * 1024 * 1024


class RequestError(Exception):
    def __init__(self, message, status=400):
        super().__init__(message)
        self.status = status


def rules(action, **payload):
    # Reuse the same register validation and spreadsheet parsing used by the frontend.
    # The worker receives values only. It has no HTTP or database responsibilities.
    result = subprocess.run(
        [os.environ.get('DASH_NODE_EXECUTABLE', 'node'), str(ROOT / 'frontend/scripts/domain-worker.mjs')],
        input=encode({'action': action, **payload}), encoding='utf-8', capture_output=True, timeout=40,
        cwd=ROOT, creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0), check=True,
    )
    output = json.loads(result.stdout)
    if 'error' in output:
        raise RequestError(output['error'], output['status'])
    return output['result']


def workspace_request(method, payload=None):
    with transaction(method != 'GET') as db:
        state = read_workspace(db)
        if method == 'GET':
            return state
        updated = rules('workspace', method=method, input=payload, saved=state)
        save_workspace(db, state['workspace'], updated)
        version = state['version'] + 1
        db.execute('UPDATE dash_workspace SET version=?, initialized=1 WHERE id=1', (version,))
        return {'workspace': updated, 'version': version, 'initialized': True, 'storage': 'sqlite'}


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
        current = db.execute('SELECT version FROM dash_workspace WHERE id=1').fetchone()[0]
        if current != version:
            raise RequestError('The workspace changed after your preview. Run the preview again.', 409)
        entry = result['entry']
        updated = result['workspace']
        save_workspace(db, state['workspace'], updated)
        db.execute("INSERT INTO dash_records (project_id,register_name,id,position,record_data) VALUES (?,'tds-import',?,0,?)",
                   (project_id, entry['id'], encode({'entry': entry, 'base64': content})))
        db.execute('UPDATE dash_workspace SET version=? WHERE id=1', (version + 1,))
        return {'entry': entry, 'saved': {**state, 'workspace': updated, 'version': version + 1}}


class Handler(BaseHTTPRequestHandler):
    def setup(self):
        super().setup()
        self.connection.settimeout(50)

    def send_data(self, status, data, content_type='application/json; charset=utf-8', headers=None):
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

    def handle_api(self):
        try:
            host = f'127.0.0.1:{self.server.server_port}'
            allowed = {host, f'localhost:{self.server.server_port}'}
            request_host = self.headers.get('Host')
            if (request_host not in allowed or self.headers.get('Sec-Fetch-Site') == 'cross-site'
                    or self.headers.get('Origin') not in (None, f'http://{request_host}')):
                raise RequestError('Request origin is not allowed.', 403)
            route = urlsplit(self.path)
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
                self.send_json(200, workspace_request(self.command, payload))
            elif route.path == '/api/tds-import' and self.command in ('GET', 'POST'):
                self.workbook_api(parse_qs(route.query))
            else:
                raise RequestError('Not found.', 404)
        except RequestError as error:
            self.send_json(error.status, {'error': str(error)})
        except (UnicodeError, json.JSONDecodeError):
            self.send_json(400, {'error': 'The request contains invalid JSON.'})
        except (BrokenPipeError, ConnectionResetError):
            pass
        except Exception:
            logging.exception('Dash backend request failed')
            self.send_json(503, {'error': 'Project records are temporarily unavailable. Please try again.'})

    def workbook_api(self, query):
        project = query.get('project', [''])[0]
        if not project or len(project) > 191:
            raise RequestError('Select a project.')
        if self.command == 'GET':
            file_id = query.get('file', [''])[0]
            with transaction() as db:
                if not file_id:
                    rows = db.execute("""SELECT json_extract(record_data,'$.entry') FROM dash_records
                        WHERE project_id=? AND register_name='tds-import'
                        ORDER BY json_extract(record_data,'$.entry.importedAt') DESC,id DESC""", (project,))
                    result = [json.loads(row[0]) for row in rows]
                else:
                    row = db.execute("SELECT record_data FROM dash_records WHERE project_id=? AND register_name='tds-import' AND id=?",
                                     (project, file_id)).fetchone()
                    if not row:
                        raise RequestError('Workbook not found.', 404)
                    archive = json.loads(row[0])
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
    with ThreadingHTTPServer(('127.0.0.1', args.port), Handler) as server:
        print(f'Dash Python API listening on http://127.0.0.1:{server.server_port}', flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass

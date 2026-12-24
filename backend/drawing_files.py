import json
import re
from datetime import datetime, timezone
from pathlib import PurePath
from urllib.error import HTTPError, URLError
from urllib.parse import quote
from urllib.request import Request, build_opener
from uuid import uuid4

from database import decode, encode, transaction
from postgres import setting
from supabase import NoRedirect, settings

BUCKET = 'dash-drawing-files'
REGISTER = 'drawing-file-revision'
MAX_BYTES = 50 * 1024 * 1024
MEDIA_TYPES = {'pdf': 'application/pdf', 'dwg': 'application/octet-stream',
               'dxf': 'application/octet-stream', 'rvt': 'application/octet-stream'}
PUBLIC_FIELDS = ('id', 'name', 'revision', 'extension', 'size', 'uploadedAt')


class DrawingFileError(Exception):
    def __init__(self, message, status=400):
        super().__init__(message)
        self.status = status


class DrawingStorage:
    def __init__(self):
        url = (setting('SUPABASE_URL') or settings()[0]).rstrip('/')
        secret = setting('SUPABASE_STORAGE_SECRET_KEY') or setting('SUPABASE_SERVICE_ROLE_KEY')
        if not re.fullmatch(r'https://[a-z0-9-]+\.supabase\.co', url) or not secret:
            raise DrawingFileError('Drawing storage requires SUPABASE_URL and a server-only SUPABASE_STORAGE_SECRET_KEY.', 503)
        self.base = url + '/storage/v1'
        self.headers = {'apikey': secret, 'Content-Type': 'application/json'}
        if not secret.startswith('sb_secret_'):
            self.headers['Authorization'] = 'Bearer ' + secret

    def request(self, path, method='GET', payload=None):
        request = Request(self.base + path, data=None if payload is None else json.dumps(payload).encode(),
                          headers=self.headers, method=method)
        try:
            with build_opener(NoRedirect()).open(request, timeout=15) as response:
                return json.load(response)
        except HTTPError as error:
            try:
                detail = json.loads(error.read(4096))
            except (ValueError, OSError):
                detail = {}
            status = detail.get('statusCode') if isinstance(detail, dict) else None
            if error.code == 404 or str(status) == '404':
                raise DrawingFileError('Drawing bucket or object was not found in Storage.', 404) from None
            raise DrawingFileError(f'Supabase Storage rejected the request (HTTP {error.code}).', 503) from None
        except (URLError, TimeoutError, ValueError):
            raise DrawingFileError('Could not reach Supabase Storage.', 503) from None

    def private_bucket(self, create=False):
        path = '/bucket/' + BUCKET
        try:
            bucket = self.request(path)
        except DrawingFileError as error:
            if error.status != 404 or not create:
                raise
            try:
                self.request('/bucket', 'POST', {'id': BUCKET, 'name': BUCKET, 'public': False,
                             'file_size_limit': MAX_BYTES, 'allowed_mime_types': list(set(MEDIA_TYPES.values()))})
            except DrawingFileError:
                # Concurrent first uploads can race to create the bucket.
                return self.private_bucket()
            bucket = self.request(path)
        if bucket.get('public') is not False:
            raise DrawingFileError('Drawing storage must be private.', 503)

    def signed_url(self, signed, prefix):
        if not isinstance(signed, str) or not signed.startswith(prefix) or '?' not in signed:
            raise DrawingFileError('Supabase Storage did not issue a valid file link.', 503)
        return self.base + signed


def require_drawing(db, project, drawing):
    if not db.execute("SELECT 1 FROM dash_records WHERE project_id=? AND register_name='design' AND id=?",
                      (project, drawing)).fetchone():
        raise DrawingFileError('Drawing row not found.', 404)


def lookup(db, project, drawing, file_id):
    row = db.execute("SELECT record_data FROM dash_records WHERE project_id=? AND register_name=? AND id=?",
                     (project, REGISTER, file_id)).fetchone()
    entry = decode(row['record_data']) if row else None
    if not entry or entry.get('drawingId') != drawing:
        raise DrawingFileError('Drawing revision not found.', 404)
    return entry


def public_entry(entry):
    return {key: entry[key] for key in PUBLIC_FIELDS}


def drawing_file_request(method, project, drawing, file_id='', action='', data=None):
    if not project or not drawing or max(len(project), len(drawing)) > 191:
        raise DrawingFileError('Select a saved drawing row.')
    if file_id and not re.fullmatch(r'[0-9a-f]{32}', file_id):
        raise DrawingFileError('Invalid drawing file ID.')
    with transaction() as db:
        require_drawing(db, project, drawing)
        if method == 'GET' and not file_id:
            records = db.execute("""SELECT record_data FROM dash_records
                WHERE project_id=? AND register_name=? AND record_data::jsonb->>'drawingId'=?
                AND record_data::jsonb->>'ready'='true' ORDER BY record_data::jsonb->>'uploadedAt' DESC, id DESC""",
                (project, REGISTER, drawing))
            return {'files': [public_entry(decode(row['record_data'])) for row in records]}
        entry = lookup(db, project, drawing, file_id) if file_id else None

    if method == 'POST' and action == 'prepare' and not entry:
        data = data if isinstance(data, dict) else {}
        name, revision, size = (data.get(key) for key in ('name', 'revision', 'size'))
        if not isinstance(name, str) or not re.fullmatch(r'[^/\\\x00-\x1f\x7f-\x9f]{1,200}', name):
            raise DrawingFileError('Choose a file with a valid name.')
        extension = PurePath(name).suffix.lower().lstrip('.')
        if extension not in MEDIA_TYPES:
            raise DrawingFileError('Choose a DWG, DXF, RVT or PDF file.')
        if not isinstance(revision, str) or not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9 ._-]{0,29}', revision.strip()):
            raise DrawingFileError('Enter a revision, such as R0 or R1.')
        if type(size) is not int or not 0 < size <= MAX_BYTES:
            raise DrawingFileError('Choose a non-empty file up to 50 MB.')
        storage = DrawingStorage()
        storage.private_bucket(create=True)
        file_id = uuid4().hex
        object_path = f'{BUCKET}/{file_id}.{extension}'
        prefix = '/object/upload/sign/'
        signed = storage.request(prefix + object_path, 'POST', {})
        upload_url = storage.signed_url(signed.get('url'), prefix + object_path + '?')
        entry = {'id': file_id, 'drawingId': drawing, 'name': name, 'revision': revision.strip(),
                 'extension': extension, 'size': size, 'ready': False}
        with transaction(write=True) as db:
            require_drawing(db, project, drawing)
            db.execute('INSERT INTO dash_records (project_id,register_name,id,position,record_data) VALUES (?,?,?,0,?)',
                       (project, REGISTER, file_id, encode(entry)))
        return {'id': file_id, 'uploadUrl': upload_url, 'contentType': MEDIA_TYPES[extension]}

    if not entry:
        raise DrawingFileError('Select a drawing revision.')
    object_path = f"{BUCKET}/{file_id}.{entry['extension']}"
    if method == 'POST' and action == 'finish':
        if not entry['ready']:
            storage = DrawingStorage()
            storage.private_bucket()
            info = storage.request('/object/info/' + object_path)
            metadata = info.get('metadata') or {}
            size = info.get('size', metadata.get('size'))
            mime = info.get('content_type') or info.get('contentType') or info.get('mimetype') or metadata.get('mimetype')
            if size != entry['size'] or mime != MEDIA_TYPES[entry['extension']]:
                raise DrawingFileError('The uploaded file size or content type did not match.')
            with transaction(write=True) as db:
                require_drawing(db, project, drawing)
                saved = {**entry, 'ready': True, 'uploadedAt': datetime.now(timezone.utc).isoformat()}
                db.execute("""UPDATE dash_records SET record_data=?
                    WHERE project_id=? AND register_name=? AND id=? AND record_data::jsonb->>'ready'='false'""",
                           (encode(saved), project, REGISTER, file_id))
                entry = lookup(db, project, drawing, file_id)
        return {'file': public_entry(entry)}

    if method == 'GET' and entry['ready'] and action == 'download':
        storage = DrawingStorage()
        storage.private_bucket()
        prefix = '/object/sign/'
        signed = storage.request(prefix + object_path, 'POST', {'expiresIn': 120})
        url = storage.signed_url(signed.get('signedURL'), prefix + object_path + '?')
        if action == 'download':
            url += '&download=' + quote(entry['name'], safe='')
        return {'url': url, 'file': public_entry(entry)}
    raise DrawingFileError('Drawing revision is not available.', 404)

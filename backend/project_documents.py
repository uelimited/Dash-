import base64
import re
from datetime import datetime, timezone
from uuid import uuid4

from database import decode, encode, transaction

MAX_DOCUMENT = 10 * 1024 * 1024
METADATA = 'project-document'
CONTENT = 'project-document-content'
DRAWINGS_FOLDER = '05 Drawings'
OTHER_FOLDER = '06 Other Documents'
CATEGORIES = {'01 Contract & LOI', '02 Project Planning', '03 MEP Technical Specifications & Makes',
              '04 BOQ', DRAWINGS_FOLDER, OTHER_FOLDER}
DRAWING_DISCIPLINES = {'Architectural', 'Structural', 'Electrical', 'HVAC', 'PHE', 'Fire Fighting', 'ELV & BMS', 'General'}


class DocumentError(Exception):
    def __init__(self, message, status=400):
        super().__init__(message)
        self.status = status


def document_request(method, project, document_id, filename, content=None, folder=None, discipline=None):
    if not project or len(project) > 191:
        raise DocumentError('Select a project.')
    if document_id and not re.fullmatch(r'[0-9a-f]{32}', document_id):
        raise DocumentError('Document not found.', 404)
    if method == 'POST' and not re.fullmatch(r'[^/\\\x00-\x1f\x7f-\x9f]{1,200}', filename or ''):
        raise DocumentError('Choose a file with a valid name of up to 200 characters.')

    with transaction(method != 'GET') as db:
        if not db.execute('SELECT 1 FROM dash_projects WHERE id=?', (project,)).fetchone():
            raise DocumentError('Project not found.', 404)
        if method == 'GET' and not document_id:
            rows = db.execute('SELECT record_data FROM dash_records WHERE project_id=? AND register_name=?',
                              (project, METADATA))
            return sorted((decode(row['record_data']) for row in rows),
                          key=lambda item: (item['uploadedAt'], item['id']), reverse=True)
        if method == 'POST':
            folder = folder or OTHER_FOLDER
            if folder not in CATEGORIES or (discipline and (folder != DRAWINGS_FOLDER or discipline not in DRAWING_DISCIPLINES)):
                raise DocumentError('Choose a valid document category and drawing discipline.')
            discipline = (discipline or 'General') if folder == DRAWINGS_FOLDER else ''
            document_id = uuid4().hex
            entry = {'id': document_id, 'name': filename, 'size': len(content),
                     'uploadedAt': datetime.now(timezone.utc).isoformat(), 'folder': folder, 'discipline': discipline}
            db.executemany('INSERT INTO dash_records (project_id,register_name,id,position,record_data) VALUES (?,?,?,0,?)', (
                (project, METADATA, document_id, encode(entry)),
                (project, CONTENT, document_id, encode({'base64': base64.b64encode(content).decode('ascii')})),
            ))
            return entry
        row = db.execute('SELECT record_data FROM dash_records WHERE project_id=? AND register_name=? AND id=?',
                         (project, METADATA, document_id)).fetchone()
        if not row:
            raise DocumentError('Document not found.', 404)
        if method == 'DELETE':
            db.execute('DELETE FROM dash_records WHERE project_id=? AND register_name IN (?,?) AND id=?',
                       (project, METADATA, CONTENT, document_id))
            return {'deleted': document_id}
        # One row holding the whole file (up to ~13 MB as base64): not stall-timed, since a single row
        # cannot report progress and a slow link may legitimately take longer than the limit.
        file_row = db.execute('SELECT record_data FROM dash_records WHERE project_id=? AND register_name=? AND id=?',
                              (project, CONTENT, document_id), watch=False).fetchone()
        if not file_row:
            raise DocumentError('Document file is unavailable.', 404)
        try:
            return decode(row['record_data']), base64.b64decode(decode(file_row['record_data'])['base64'], validate=True)
        except (KeyError, TypeError, ValueError) as error:
            raise DocumentError('Document file could not be read.', 503) from error

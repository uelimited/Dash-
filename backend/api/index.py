import hmac
import os
import sys
from pathlib import Path
from urllib.parse import urlsplit

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from main import Handler, RequestError
from postgres import storage_mode


class handler(Handler):
    def request_route(self):
        route = self.headers.get('X-Dash-Route', '/health')
        if route == '/health' and self.command == 'GET':
            return urlsplit(route)

        token = os.environ.get('DASH_BACKEND_TOKEN', '')
        supplied = self.headers.get('Authorization', '')
        if not token or not hmac.compare_digest(supplied.encode(), f'Bearer {token}'.encode()):
            raise RequestError('Backend authorization required.', 401)
        if storage_mode() != 'supabase':
            raise RequestError('Configure Supabase for the hosted backend.', 503)
        if not route.startswith('/api/') or '?' in route or '#' in route:
            raise RequestError('Invalid API route.', 404)
        return urlsplit(route)._replace(query=urlsplit(self.path).query)

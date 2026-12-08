import os
import re
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.request import HTTPRedirectHandler, Request, build_opener

URL_NAME = 'NEXT_PUBLIC_SUPABASE_URL'
KEY_NAME = 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY'


def settings():
    env_file = Path(__file__).resolve().parent.parent / 'frontend/.env.local'
    local = {}
    if env_file.is_file():
        for line in env_file.read_text(encoding='utf-8-sig').splitlines():
            name, _, value = line.partition('=')
            if name.strip() in (URL_NAME, KEY_NAME):
                local[name.strip()] = value.strip().strip('"\'')
    return tuple(os.environ.get(name) or local.get(name, '') for name in (URL_NAME, KEY_NAME))


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def main():
    url, key = settings()
    url = url.rstrip('/')
    if not re.fullmatch(r'https://[a-z0-9-]+\.supabase\.co', url):
        raise SystemExit('Set NEXT_PUBLIC_SUPABASE_URL to your HTTPS Supabase project URL.')
    if not re.fullmatch(r'sb_publishable_[A-Za-z0-9_-]+', key):
        raise SystemExit('Set NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY to your project’s publishable key.')
    try:
        request = Request(f'{url}/auth/v1/health', headers={'apikey': key})
        with build_opener(NoRedirect()).open(request, timeout=8) as response:
            print(f'Supabase accepted the connection (HTTP {response.status}).')
    except HTTPError as error:
        raise SystemExit(f'Supabase connection check returned HTTP {error.code}. Check the project URL and publishable key.') from None
    except (URLError, TimeoutError):
        raise SystemExit('Could not reach Supabase. Check the network connection and project status.') from None


if __name__ == '__main__':
    main()

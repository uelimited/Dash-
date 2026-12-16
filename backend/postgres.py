import os
import re
from contextlib import contextmanager
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
_pool = None


def setting(name):
    if name in os.environ:
        return os.environ[name]
    env_file = ROOT / 'backend/.env'
    if env_file.is_file():
        for line in env_file.read_text(encoding='utf-8-sig').splitlines():
            key, _, value = line.partition('=')
            if key.strip() == name:
                return value.strip().strip('"\'')
    return ''


def storage_mode():
    mode = setting('DASH_STORAGE') or 'sqlite'
    if mode not in ('sqlite', 'supabase'):
        raise ValueError('DASH_STORAGE must be sqlite or supabase.')
    return mode


class PostgresDatabase:
    storage = 'supabase'

    def __init__(self, connection):
        self.connection = connection

    def execute(self, statement, params=()):
        # Workspace queries share the same parameter markers as SQLite.
        return self.connection.execute(statement.replace('?', '%s'), params)

    def executemany(self, statement, rows):
        with self.connection.cursor() as cursor:
            cursor.executemany(statement.replace('?', '%s'), rows)


def connection_settings():
    dsn = setting('SUPABASE_DB_URL')
    if not dsn:
        raise RuntimeError('Configure SUPABASE_DB_URL in backend/.env.')
    try:
        import psycopg
        from psycopg.conninfo import conninfo_to_dict, make_conninfo
        from psycopg.rows import dict_row
    except ImportError as error:
        raise RuntimeError('Install the Python dependency in backend/requirements.txt.') from error

    params = conninfo_to_dict(dsn)
    host = params.get('host', '')
    port = params.get('port', '5432')
    if not host or not params.get('user') or port not in ('5432', '6543'):
        raise RuntimeError('Use a PostgreSQL connection on port 5432 or a transaction pooler on port 6543.')
    if params.get('sslmode') not in (None, 'require', 'verify-ca', 'verify-full'):
        raise RuntimeError('The Supabase database connection must use TLS.')

    # Hosted containers may scale out. Transaction pooling lets their idle
    # clients share DB sessions and accepts the existing shared-pooler URL.
    if os.environ.get('DASH_CONTAINER') == '1' and host.endswith('.pooler.supabase.com') and port == '5432':
        port = '6543'
        dsn = make_conninfo(dsn, port=port)

    options = {'connect_timeout': 8, 'sslmode': params.get('sslmode', 'require'), 'row_factory': dict_row}
    if port == '6543':
        options['prepare_threshold'] = None
    return psycopg, dsn, options


@contextmanager
def postgres_pool():
    global _pool
    from psycopg_pool import ConnectionPool

    _, dsn, options = connection_settings()
    with ConnectionPool(dsn, kwargs=options, min_size=1, max_size=4, timeout=12, open=True) as pool:
        _pool = pool
        try:
            yield
        finally:
            _pool = None


def postgres_schema(explicit=None):
    name = explicit or setting('DASH_SUPABASE_SCHEMA') or 'dash_live'
    if not re.fullmatch(r'dash_[a-z0-9]+(?:_[a-z0-9]+)*', name) or len(name) > 63:
        raise ValueError('Use a schema name starting with dash_, such as dash_live.')
    return name


@contextmanager
def postgres_transaction(write=False, bootstrap=False, schema=None):
    target = postgres_schema(schema)
    if _pool is None:
        psycopg, dsn, options = connection_settings()
        context = psycopg.connect(dsn, **options)
    else:
        context = _pool.connection()
    with context as connection:
        from psycopg import IsolationLevel

        connection.read_only = not write
        connection.isolation_level = IsolationLevel.READ_COMMITTED if write else IsolationLevel.REPEATABLE_READ
        connection.execute(f'SET LOCAL search_path = "{target}", pg_catalog;' " SET LOCAL lock_timeout = '8s'; SET LOCAL statement_timeout = '45s';",
                           prepare=False)
        if bootstrap:
            connection.execute('SELECT pg_advisory_xact_lock(691663020217892403)')
        if write and not bootstrap:
            # Acquire before reading so existing conflict checks see the last committed version.
            connection.execute('SELECT version FROM dash_workspace WHERE id=1 FOR UPDATE').fetchone()
        yield PostgresDatabase(connection)

import logging
import os
import re
from contextlib import contextmanager
from pathlib import Path

import stall_timer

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


class PostgresDatabase:
    """A transaction's connection. `stall` is the stall-timer limit in seconds (None: no timer).

    Read-only transactions get a limit; write transactions do not, so a commit is never cut off midway
    and left uncertain.
    """

    def __init__(self, connection, stall=None):
        self.connection = connection
        self.stall = stall

    def execute(self, statement, params=(), watch=True):
        # Dash SQL uses question marks for bound parameters. A plain execute receives the whole result
        # before returning, so the timer covers the network wait. Pass watch=False for a single very large
        # row (a stored file), whose download may legitimately take longer than the limit.
        with stall_timer.watch(self.connection, self.stall if watch else None, 'query'):
            return self.connection.execute(statement.replace('?', '%s'), params)

    def executemany(self, statement, rows):
        with stall_timer.watch(self.connection, self.stall, 'query'), self.connection.cursor() as cursor:
            cursor.executemany(statement.replace('?', '%s'), rows)

    @contextmanager
    def pipeline(self):
        """Pipeline mode (several queries, one round trip), with the timer covering the whole batch."""
        with stall_timer.watch(self.connection, self.stall, 'query batch'), self.connection.pipeline():
            yield

    def stream(self, statement, params=()):
        """Yield rows as they arrive. The timer restarts on every row: only silence counts as a stall."""
        with stall_timer.watch(self.connection, self.stall, 'read'), self.connection.cursor() as cursor:
            for row in cursor.stream(statement.replace('?', '%s'), params):
                stall_timer.kick(self.connection)
                yield row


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

    # Transactions are started explicitly (see postgres_transaction) so that BEGIN and the per-transaction
    # settings travel in one round trip instead of three.
    options = {'connect_timeout': 8, 'sslmode': params.get('sslmode', 'require'), 'row_factory': dict_row,
               'autocommit': True}
    if port == '6543':
        options['prepare_threshold'] = None
    return psycopg, dsn, options


class ConnectionLost(Exception):
    """The database connection dropped. Raised instead of the driver error so callers can retry reads."""


# Measured on this setup: Supabase connections are dropped after roughly 10-40 s, even with TCP
# keepalives. Checking idle pooled connections every few seconds replaces dead ones in the background,
# so requests rarely start on a dead connection (and never pay the ~1.5 s reconnect themselves).
POOL_CHECK_SECONDS = 5
POOL_MAX_SIZE = 4
# Enough attempts to get past every idle pooled connection (all may have died during a quiet spell)
# and still reach a freshly opened one. Detecting a dead connection is immediate.
SETUP_ATTEMPTS = POOL_MAX_SIZE + 2
MAX_STALL_RETRIES = 1


@contextmanager
def postgres_pool():
    global _pool
    import threading
    from psycopg_pool import ConnectionPool

    _, dsn, options = connection_settings()
    stop = threading.Event()

    def keep_fresh(pool):
        while not stop.wait(POOL_CHECK_SECONDS):
            try:
                pool.check()
            except Exception:
                pass  # the next check, or the setup retry in postgres_transaction, will deal with it

    with ConnectionPool(dsn, kwargs=options, min_size=1, max_size=POOL_MAX_SIZE, timeout=12, open=True) as pool:
        _pool = pool
        threading.Thread(target=keep_fresh, args=(pool,), daemon=True, name='dash-pool-check').start()
        try:
            yield
        finally:
            stop.set()
            _pool = None


def postgres_schema(explicit=None):
    name = explicit or setting('DASH_SUPABASE_SCHEMA') or 'dash_live'
    if not re.fullmatch(r'dash_[a-z0-9]+(?:_[a-z0-9]+)*', name) or len(name) > 63:
        raise ValueError('Use a schema name starting with dash_, such as dash_live.')
    return name


LOCK_WAIT_SECONDS = 8  # lock_timeout below


def _settings_sql(target):
    return (f'SET LOCAL search_path = "{target}", pg_catalog; '
            f"SET LOCAL lock_timeout = '{LOCK_WAIT_SECONDS}s'; SET LOCAL statement_timeout = '45s'")


def _acquire():
    """Return (connection, release). release(connection) gives it back to the pool or closes it."""
    if _pool is None:
        psycopg, dsn, options = connection_settings()
        return psycopg.connect(dsn, **options), lambda connection: connection.close()
    return _pool.getconn(), _pool.putconn


def _is_lost(connection, error):
    """True if `error` means the connection itself failed (not a SQL error such as a lock timeout).

    psycopg does not always mark a dropped connection as broken, so the reliable signal is that real
    server errors carry a SQLSTATE code while network failures do not.
    """
    import psycopg

    if not isinstance(error, psycopg.OperationalError) or type(error).__name__ == 'PoolTimeout':
        return False  # pool exhaustion already waited its full timeout: retrying would multiply the wait
    return (connection is None or connection.broken or connection.closed
            or getattr(error, 'sqlstate', None) is None)


def _release(connection, release, lost=False):
    from psycopg.pq import TransactionStatus

    # A connection the stall timer cut is unusable even if the last call happened to succeed.
    if stall_timer.consume_fired(connection) or lost:
        connection.close()  # make sure the pool discards it instead of handing it out again
    else:
        try:
            if not connection.closed and connection.info.transaction_status != TransactionStatus.IDLE:
                with stall_timer.watch(connection, stall_timer.STALL_SECONDS, 'rollback'):
                    connection.execute('ROLLBACK')
        except Exception:
            connection.close()
        if stall_timer.consume_fired(connection):
            connection.close()  # the rollback itself stalled and was cut
    release(connection)


def _run_setup(statement, stall):
    """Get a connection and run `statement` on it, retrying on a fresh connection if it was dead or stalled.

    Retrying is always safe here: nothing has been done in the transaction yet. `stall` is the stall-timer
    limit for this statement. Returns (connection, release, cursor).
    """
    stalls = 0
    for attempt in range(1, SETUP_ATTEMPTS + 1):
        connection = release = None
        try:
            connection, release = _acquire()
            with stall_timer.watch(connection, stall, 'request start'):
                cursor = connection.execute(statement, prepare=False)
            return connection, release, cursor
        except Exception as error:
            lost = _is_lost(connection, error)
            stalled = connection is not None and stall_timer.was_fired(connection)
            if connection is not None:
                _release(connection, release, lost)
            if not lost:
                raise  # e.g. lock or statement timeout, or pool timeout: a real error, not a dead connection
            # Dead pooled connections fail instantly, so several retries cost little. A stall costs the full
            # limit each time, so after one retry give up: a persistent outage then ends in a clear error
            # within seconds instead of hanging for the length of every retry.
            stalls += stalled
            if attempt == SETUP_ATTEMPTS or stalls > MAX_STALL_RETRIES:
                raise ConnectionLost('The database connection could not be established.') from error
            logging.warning('Dash database connection was dropped; retrying on a fresh one (%s/%s)',
                            attempt, SETUP_ATTEMPTS - 1)


@contextmanager
def postgres_transaction(write=False, schema=None):
    target = postgres_schema(schema)
    level = 'READ COMMITTED READ WRITE' if write else 'REPEATABLE READ READ ONLY'
    # One round trip: BEGIN, the settings and (for writes) the workspace lock, as one simple-protocol message.
    setup = f'BEGIN ISOLATION LEVEL {level}; {_settings_sql(target)}'
    if write:
        # Acquire before reading so existing conflict checks see the last committed version.
        setup += '; SELECT version FROM dash_workspace WHERE id=1 FOR UPDATE'
    # The start may wait up to lock_timeout (8 s) for another writer's lock, so writes get extra time there.
    # After the start, only reads are timed (see PostgresDatabase).
    stall = stall_timer.STALL_SECONDS
    connection, release, _ = _run_setup(setup, stall + LOCK_WAIT_SECONDS if write else stall)
    try:
        yield PostgresDatabase(connection, None if write else stall)
        with stall_timer.watch(connection, None if write else stall, 'commit'):
            connection.execute('COMMIT')
    except BaseException as error:
        lost = _is_lost(connection, error)
        _release(connection, release, lost)
        if lost:
            raise ConnectionLost('The database connection was lost during the request.') from error
        raise
    _release(connection, release)


def postgres_quick_read(query, params=(), schema=None):
    """Run one read-only SELECT in a single round trip and return its rows.

    The settings and the query go as one simple-protocol message, which Postgres runs as one implicit
    transaction (SET LOCAL applies to it and is gone afterwards). Parameters use '?' like the rest of
    Dash's SQL and are bound client-side with proper quoting. Retried on a fresh connection if dropped.
    """
    from psycopg import sql

    target = postgres_schema(schema)
    template = query.replace('{', '{{').replace('}', '}}').replace('?', '{}')
    statement = (sql.SQL(_settings_sql(target) + '; ') + sql.SQL(template).format(*map(sql.Literal, params)))

    # _run_setup sends the whole message (settings + query) and already retries a dropped or stalled connection.
    connection, release, cursor = _run_setup(statement, stall_timer.STALL_SECONDS)
    try:
        while cursor.description is None and cursor.nextset():
            pass  # skip the SET results; the SELECT's rows are the last result
        rows = cursor.fetchall()
    except Exception as error:
        lost = _is_lost(connection, error)
        _release(connection, release, lost)
        if lost:
            raise ConnectionLost('The database connection was lost during the request.') from error
        raise
    _release(connection, release)
    return rows

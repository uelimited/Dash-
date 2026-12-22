"""Cut off database reads that stop receiving data, so they can be retried on a fresh connection.

Measured on this setup: the network path to Supabase sometimes stalls. A request then waits 19-25 s
with no reply before the operating system finally reports the connection dead. This timer notices
"no data for N seconds" instead and shuts the connection's socket, which makes the waiting call fail
at once; the existing retry logic in postgres.py then runs the read again on a fresh connection.

Big multi-row reads call kick() on every row, so a slow but steady download is never cut off: only
silence counts. Set DASH_DB_STALL_SECONDS to change the limit (default 6 s).
"""
import logging
import os
import socket
import threading
import time
from contextlib import contextmanager

STALL_SECONDS = float(os.environ.get('DASH_DB_STALL_SECONDS', '6'))
_CHECK_EVERY = 0.25

_lock = threading.Lock()
_armed = {}    # id(connection) -> [connection, deadline, seconds, label]
_fired = set()  # ids of connections whose socket was cut
_thread = None


def _cut(connection):
    """Shut the connection's socket so any call waiting on it returns an error immediately."""
    try:
        sock = socket.socket(fileno=connection.pgconn.socket)
    except Exception:
        return  # already closed
    try:
        sock.shutdown(socket.SHUT_RDWR)
    except OSError:
        pass
    finally:
        sock.detach()  # psycopg still owns the socket; it closes it when the connection is discarded


def _watch_loop():
    while True:
        time.sleep(_CHECK_EVERY)
        now = time.monotonic()
        with _lock:
            expired = [key for key, entry in _armed.items() if entry[1] <= now]
            for key in expired:
                connection, _, seconds, label = _armed.pop(key)
                _fired.add(key)
                _cut(connection)
                logging.warning('Dash database %s received no data for %.0f s; cutting the connection so it '
                                'can be retried', label, seconds)


@contextmanager
def watch(connection, seconds, label):
    """Arm the timer for `connection` while the block runs. seconds=None disables it.

    Nested calls on the same connection are no-ops: the outermost block owns the timer.
    """
    global _thread
    key = id(connection)
    owner = False
    if seconds is not None:
        with _lock:
            if key not in _armed:
                _armed[key] = [connection, time.monotonic() + seconds, seconds, label]
                owner = True
                if _thread is None:
                    _thread = threading.Thread(target=_watch_loop, daemon=True, name='dash-db-stall-timer')
                    _thread.start()
    try:
        yield
    finally:
        if owner:
            with _lock:
                _armed.pop(key, None)


def kick(connection):
    """Data arrived: restart the countdown for this connection."""
    with _lock:
        entry = _armed.get(id(connection))
        if entry is not None:
            entry[1] = time.monotonic() + entry[2]


def was_fired(connection):
    """True if the timer cut this connection (without clearing the flag; see consume_fired)."""
    with _lock:
        return id(connection) in _fired


def consume_fired(connection):
    """True (once) if the timer cut this connection. Such a connection must not go back into the pool."""
    with _lock:
        if id(connection) in _fired:
            _fired.discard(id(connection))
            return True
    return False

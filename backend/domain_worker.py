"""Pool of long-lived Node processes that run the shared TypeScript domain rules.

Starting Node for every request cost a runtime start, loading the TypeScript compiler and parsing
the project-update data each time. Here each worker starts once, keeps its modules loaded, and
answers one JSON line per request (see frontend/scripts/domain-worker.mjs).
"""
import atexit
import itertools
import json
import os
import queue
import subprocess
import threading
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WORKER_SCRIPT = ROOT / 'frontend/scripts/domain-worker.mjs'
POOL_SIZE = max(1, int(os.environ.get('DASH_DOMAIN_WORKERS', '2')))


class WorkerFailure(RuntimeError):
    """The worker crashed, timed out or reported an unexpected error."""


class DomainWorker:
    def __init__(self):
        self._lock = threading.Lock()
        self._process = None
        self._replies = None
        self._ids = itertools.count(1)

    def _start(self):
        self._process = subprocess.Popen(
            [os.environ.get('DASH_NODE_EXECUTABLE', 'node'), str(WORKER_SCRIPT)],
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, encoding='utf-8', bufsize=1, cwd=ROOT,
            creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0),
        )
        self._replies = queue.Queue()
        threading.Thread(target=self._read, args=(self._process, self._replies), daemon=True).start()

    @staticmethod
    def _read(process, replies):
        for line in process.stdout:
            if line.startswith('{'):
                replies.put(line)
        replies.put(None)  # the process closed stdout

    def _stop(self):
        process, self._process = self._process, None
        if process is not None:
            try:
                process.kill()
                process.wait(timeout=5)
            except Exception:
                pass

    def stop(self):
        with self._lock:
            self._stop()

    def acquire(self, blocking=True):
        return self._lock.acquire(blocking)

    def release(self):
        self._lock.release()

    def call_locked(self, request, timeout):
        """Send one request and wait for its reply. The caller must hold the worker's lock."""
        if self._process is None or self._process.poll() is not None:
            self._stop()
            self._start()
        message_id = next(self._ids)
        try:
            self._process.stdin.write(json.dumps({'id': message_id, 'request': request}, ensure_ascii=False,
                                                 allow_nan=False, separators=(',', ':')) + '\n')
            self._process.stdin.flush()
            while True:
                line = self._replies.get(timeout=timeout)
                if line is None:
                    raise WorkerFailure('The domain worker exited.')
                reply = json.loads(line)
                if reply.get('id') == message_id:
                    break
        except (queue.Empty, OSError, ValueError) as error:
            self._stop()  # never reuse a worker whose state is unknown
            raise WorkerFailure(f'The domain worker failed ({type(error).__name__}).') from error
        except WorkerFailure:
            self._stop()
            raise
        if 'fatal' in reply:
            raise WorkerFailure(reply['fatal'])
        return reply


_workers = [DomainWorker() for _ in range(POOL_SIZE)]
_next = itertools.count()


def call(request, timeout=40):
    """Run one domain request on a free worker and return its reply dict."""
    # Prefer an idle worker so a slow request (a workbook import) does not block the others.
    for worker in _workers:
        if worker.acquire(False):
            break
    else:
        worker = _workers[next(_next) % len(_workers)]
        worker.acquire()
    try:
        return worker.call_locked(request, timeout)
    finally:
        worker.release()


def warm_up():
    """Start every worker and load the domain modules before the first real request."""
    def warm(worker):
        worker.acquire()
        try:
            worker.call_locked({'action': 'warmup'}, 60)
        finally:
            worker.release()
    threads = [threading.Thread(target=warm, args=(worker,), daemon=True) for worker in _workers]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()


def shutdown():
    for worker in _workers:
        worker.stop()


atexit.register(shutdown)

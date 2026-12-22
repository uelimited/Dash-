"""Lightweight timing logs for finding where Dash spends its time.

Output goes to stderr as "[timing] <label> <ms> ms key=value ...". Set DASH_TIMING=0 to turn it off.
"""
import logging
import os
import sys
import time
from contextlib import contextmanager

ENABLED = os.environ.get('DASH_TIMING', '1') != '0'
_log = logging.getLogger('dash.timing')
if ENABLED and not _log.handlers:
    _handler = logging.StreamHandler(sys.stderr)
    _handler.setFormatter(logging.Formatter('%(asctime)s [timing] %(message)s', '%H:%M:%S'))
    _log.addHandler(_handler)
    _log.setLevel(logging.INFO)
    _log.propagate = False


def record(label, started, **info):
    """Log the time since `started` (a time.perf_counter() value)."""
    if not ENABLED:
        return
    extra = ' '.join(f'{key}={value}' for key, value in info.items())
    _log.info('%s %.1f ms %s', label, (time.perf_counter() - started) * 1000, extra)


@contextmanager
def timed(label, **info):
    """Time a block. The yielded dict can be filled in (row counts, sizes) before the block ends."""
    started = time.perf_counter()
    try:
        yield info
    finally:
        record(label, started, **info)

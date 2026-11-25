#!/usr/bin/env python3
"""AC-148: Production smoke test for ARIA Mule app.

Verifies four endpoints after deploy:
  1. GET  /health                  → {status: "ok"}
  2. POST /api/v1/ask              → HTTP 200, non-empty answer field (≤60s)
  3. GET  /api/v1/crm/status       → HTTP 200, {configured: true}
  4. GET  /api/v1/alerts           → HTTP 200

Usage:
  python3 tests/smoke-test.py --host https://your-mule-host.cloudhub.io

Environment:
  ARIA_MULE_HOST                        override --host from env
  ARIA_ANYPOINT_PLATFORM_CLIENT_ID      client_id header for API Manager enforcement
  ARIA_ANYPOINT_PLATFORM_CLIENT_SECRET  client_secret header for API Manager enforcement

Exit codes:
  0  all checks passed
  1  one or more checks failed
"""

import argparse
import json
import os
import sys
import time
import urllib.error
import urllib.request

TIMEOUT_ASK_S = 60

# API Manager client enforcement headers (injected via env in CI; empty string = no enforcement locally).
_CLIENT_ID     = os.environ.get('ARIA_ANYPOINT_PLATFORM_CLIENT_ID', '')
_CLIENT_SECRET = os.environ.get('ARIA_ANYPOINT_PLATFORM_CLIENT_SECRET', '')


def _auth_headers(extra: dict | None = None) -> dict:
    h = {}
    if _CLIENT_ID:
        h['client_id'] = _CLIENT_ID
    if _CLIENT_SECRET:
        h['client_secret'] = _CLIENT_SECRET
    if extra:
        h.update(extra)
    return h


def get(host: str, path: str, timeout: int = 10) -> tuple:
    """Return (status_code, body_dict). Raises on network error."""
    url = host.rstrip('/') + path
    req = urllib.request.Request(url, headers=_auth_headers())
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return resp.status, json.loads(resp.read())
    except urllib.error.HTTPError as e:
        return e.code, {}
    except Exception as e:
        raise ConnectionError(f"GET {url} failed: {e}") from e


def post(host: str, path: str, body: dict, timeout: int = 10) -> tuple:
    """Return (status_code, body_dict). Raises on network error."""
    url = host.rstrip('/') + path
    data = json.dumps(body).encode()
    req = urllib.request.Request(url, data=data,
                                 headers=_auth_headers({'Content-Type': 'application/json'}))
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return resp.status, json.loads(resp.read())
    except urllib.error.HTTPError as e:
        return e.code, {}
    except Exception as e:
        raise ConnectionError(f"POST {url} failed: {e}") from e


def check(label: str, ok: bool, detail: str = '') -> bool:
    """Print result and return ok."""
    status = 'PASS' if ok else 'FAIL'
    line = f"  [{status}] {label}"
    if detail:
        line += f" — {detail}"
    print(line)
    return ok


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__,
                                     formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--host', default=os.environ.get('ARIA_MULE_HOST', 'http://localhost:8081'),
                        help='Mule base URL (default: ARIA_MULE_HOST env or http://localhost:8081)')
    args = parser.parse_args()
    host = args.host

    print(f"ARIA smoke test against {host}")
    passed = 0
    total = 0

    # 1. Health check.
    total += 1
    try:
        code, body = get(host, '/health')
        ok = check('GET /health → {status: ok}', code == 200 and body.get('status') == 'ok',
                   f"HTTP {code} body={body}")
    except ConnectionError as e:
        ok = check('GET /health → {status: ok}', False, str(e))
    if ok:
        passed += 1

    # 2. Ask endpoint — non-empty answer within 60 s.
    total += 1
    try:
        t0 = time.time()
        code, body = post(host, '/api/v1/ask',
                          {'question': 'Should we contact stockwise.com?',
                           'account': 'Stockwise'},
                          timeout=TIMEOUT_ASK_S)
        elapsed = round(time.time() - t0, 1)
        ok = check('POST /api/v1/ask → 200 with answer',
                   code == 200 and bool((body.get('answer') or '').strip()),
                   f"HTTP {code} elapsed={elapsed}s")
    except ConnectionError as e:
        ok = check('POST /api/v1/ask → 200 with answer', False, str(e))
    if ok:
        passed += 1

    # 3. CRM status.
    total += 1
    try:
        code, body = get(host, '/api/v1/crm/status')
        ok = check('GET /api/v1/crm/status → 200 configured=true',
                   code == 200 and body.get('configured') is True,
                   f"HTTP {code} configured={body.get('configured')}")
    except ConnectionError as e:
        ok = check('GET /api/v1/crm/status → 200 configured=true', False, str(e))
    if ok:
        passed += 1

    # 4. Alerts feed.
    total += 1
    try:
        code, body = get(host, '/api/v1/alerts')
        ok = check('GET /api/v1/alerts → 200', code == 200,
                   f"HTTP {code}")
    except ConnectionError as e:
        ok = check('GET /api/v1/alerts → 200', False, str(e))
    if ok:
        passed += 1

    print(f"\n{passed}/{total} checks passed.")
    return 0 if passed == total else 1


if __name__ == '__main__':
    sys.exit(main())

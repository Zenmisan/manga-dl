"""Auth hardening tests.

Run:  cd backend && venv/bin/python tests/test_access.py   (also collectable by pytest)

Tokens are signed with a throwaway EC key that the tests install as the
Supabase JWKS, so "verified" really means signature-checked.
"""
import asyncio
import json
import sys
import time
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import jwt as pyjwt
from cryptography.hazmat.primitives.asymmetric import ec
from fastapi import HTTPException
from fastapi.testclient import TestClient
from jwt.algorithms import ECAlgorithm
from starlette.requests import Request

from app.config import get_settings
from app.core import access, supabase_auth
from app.main import app

GOOD_KEY = ec.generate_private_key(ec.SECP256R1())
OTHER_KEY = ec.generate_private_key(ec.SECP256R1())  # attacker's key, not in JWKS
JWKS = {"keys": [{**json.loads(ECAlgorithm.to_jwk(GOOD_KEY.public_key())), "kid": "test-kid", "alg": "ES256"}]}
ADMIN = "admin@example.com"
USER_ID = "11111111-2222-3333-4444-555555555555"


def token(email: str = "user@example.com", key=GOOD_KEY, sub: str = USER_ID, exp_in: int = 3600) -> str:
    claims = {"sub": sub, "email": email, "aud": "authenticated",
              "iss": "https://test.supabase.co/auth/v1", "exp": int(time.time()) + exp_in}
    return pyjwt.encode(claims, key, algorithm="ES256", headers={"kid": "test-kid"})


def unsigned_token(email: str = ADMIN) -> str:
    claims = {"sub": USER_ID, "email": email, "aud": "authenticated", "iss": "https://x.supabase.co/auth/v1"}
    return pyjwt.encode(claims, None, algorithm="none")


def request(headers: dict | None = None, query: str = "") -> Request:
    raw = [(k.lower().encode(), v.encode()) for k, v in (headers or {}).items()]
    return Request({"type": "http", "method": "GET", "path": "/", "headers": raw, "query_string": query.encode()})


def bearer(t: str) -> dict:
    return {"Authorization": f"Bearer {t}"}


def configure(api_key: str | None):
    s = get_settings()
    s.API_KEY = api_key
    s.SUPABASE_URL = "https://test.supabase.co"
    s.SUPABASE_JWT_SECRET = None
    s.ADMIN_EMAILS = ADMIN


async def fake_jwks(_url: str) -> dict:
    return JWKS


def run(coro):
    return asyncio.run(coro)


def expect_status(coro, status: int):
    try:
        run(coro)
    except HTTPException as e:
        assert e.status_code == status, f"expected {status}, got {e.status_code}"
        return
    raise AssertionError(f"expected HTTP {status}, call succeeded")


# ── Identity: only signature-verified tokens count ───────────────────────────

def test_verified_token_gives_user_and_email():
    configure(None)
    with patch.object(supabase_auth, "_get_jwks", fake_jwks):
        assert run(supabase_auth.get_current_user(request(bearer(token())))) == USER_ID
        assert run(supabase_auth.get_current_user_email(request(bearer(token("a@b.co"))))) == "a@b.co"


def test_forged_tokens_are_rejected():
    configure(None)
    with patch.object(supabase_auth, "_get_jwks", fake_jwks):
        for bad in (token(key=OTHER_KEY), unsigned_token(), "not-a-jwt"):
            expect_status(supabase_auth.get_current_user(request(bearer(bad))), 401)
            assert run(supabase_auth.get_current_user_email(request(bearer(bad)))) is None


def test_expired_token_rejected():
    configure(None)
    with patch.object(supabase_auth, "_get_jwks", fake_jwks):
        expect_status(supabase_auth.get_current_user(request(bearer(token(exp_in=-60)))), 401)


# ── Admin ────────────────────────────────────────────────────────────────────

def test_admin_requires_verified_allow_listed_email():
    configure(None)
    with patch.object(supabase_auth, "_get_jwks", fake_jwks):
        run(access.assert_admin(request(bearer(token(ADMIN)))))
        run(access.assert_admin(request(bearer(token(ADMIN.upper())))))  # case-insensitive
        expect_status(access.assert_admin(request(bearer(token("user@example.com")))), 403)
        expect_status(access.assert_admin(request(bearer(token(ADMIN, key=OTHER_KEY)))), 403)  # forged admin
        expect_status(access.assert_admin(request(bearer(unsigned_token(ADMIN)))), 403)
        expect_status(access.assert_admin(request()), 403)


def test_server_key_is_admin_only_when_set_and_correct():
    configure("server-secret")
    run(access.assert_admin(request({"X-API-Key": "server-secret"})))
    expect_status(access.assert_admin(request({"X-API-Key": "mgdl-creator"})), 403)
    configure(None)  # unset key never grants admin
    expect_status(access.assert_admin(request({"X-API-Key": ""})), 403)


def test_admin_emails_parsing():
    get_settings().ADMIN_EMAILS = " A@x.co , b@y.co,, "
    assert access.admin_emails() == {"a@x.co", "b@y.co"}


# ── Route gate (HTTP) ────────────────────────────────────────────────────────

client = TestClient(app)
CUSTOM = {k: "x" for k in ("name", "base_url", "search_url_template", "manga_url_template", "chapter_url_template",
                           "search_result_selector", "title_selector", "cover_selector", "chapter_list_selector",
                           "page_image_selector")}


def test_gate_disabled_when_api_key_unset():
    configure(None)
    assert client.get("/api/settings/providers").status_code == 200


def test_gate_with_api_key_set():
    configure("server-secret")
    with patch.object(supabase_auth, "_get_jwks", fake_jwks):
        # Public routes stay open for guests, and a stale key is ignored rather than rejected.
        assert client.get("/api/settings/providers").status_code == 200
        assert client.get("/api/settings/providers", headers={"X-API-Key": "mgdl-creator"}).status_code == 200
        # Protected route: needs a verified token or the server key.
        url = "/api/settings/providers/custom"
        body = {**CUSTOM, "id": f"test-{time.time_ns()}"}
        assert client.post(url, json=body).status_code == 401
        assert client.post(url, json=body, headers={"X-API-Key": "mgdl-creator"}).status_code == 401
        assert client.post(url, json=body, headers=bearer(token(key=OTHER_KEY))).status_code == 401
        # Verified non-admin passes the gate but is stopped by the admin guard.
        r = client.post(url, json=body, headers=bearer(token()))
        assert r.status_code == 403, r.text
        # Verified admin and the server key both get through.
        assert client.post(url, json=body, headers=bearer(token(ADMIN))).status_code == 200
        body2 = {**CUSTOM, "id": f"test-{time.time_ns()}"}
        assert client.post(url, json=body2, headers={"X-API-Key": "server-secret"}).status_code == 200


def test_public_routes_exist():
    paths = {getattr(r, "path", None) for r in app.routes}
    missing = access.PUBLIC_ROUTES - paths
    assert not missing, f"PUBLIC_ROUTES lists routes that do not exist: {missing}"


def test_configure_endpoints_admin_only_with_key_unset():
    configure(None)
    with patch.object(supabase_auth, "_get_jwks", fake_jwks):
        body = {"base_url": "http://169.254.169.254/"}
        assert client.post("/api/sources/configure/suwayomi", json=body).status_code == 403
        assert client.post("/api/sources/configure/suwayomi", json=body, headers=bearer(token(ADMIN, key=OTHER_KEY))).status_code == 403
        assert client.post("/api/sources/configure/suwayomi", json=body, headers=bearer(token())).status_code == 403


def test_server_upload_route_removed():
    configure(None)
    paths = {(getattr(r, "path", None), m) for r in app.routes for m in getattr(r, "methods", set()) or set()}
    assert ("/api/library/upload", "POST") not in paths
    assert client.post("/api/library/upload", files={"file": ("a.cbz", b"x")}).status_code in (404, 405)


if __name__ == "__main__":
    tests = [(n, f) for n, f in sorted(globals().items()) if n.startswith("test_") and callable(f)]
    failed = 0
    for name, fn in tests:
        try:
            fn()
            print(f"PASS {name}")
        except Exception as e:  # noqa: BLE001
            failed += 1
            print(f"FAIL {name}: {type(e).__name__}: {e}")
    print(f"\n{len(tests) - failed}/{len(tests)} passed")
    sys.exit(1 if failed else 0)

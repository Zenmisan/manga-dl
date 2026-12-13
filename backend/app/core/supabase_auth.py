"""
Validate Supabase JWT tokens sent as Bearer in Authorization header.
Supports both ES256 (current ECC key via JWKS) and HS256 (legacy shared secret).
"""
import logging
import time
import httpx
import jwt as pyjwt
from jwt.algorithms import ECAlgorithm
from fastapi import HTTPException, Request
from app.config import get_settings

log = logging.getLogger(__name__)

# JWKS cache — refresh every 10 minutes
_jwks_cache: dict = {}
_jwks_fetched_at: float = 0.0
_JWKS_TTL = 600  # seconds


async def _get_jwks(supabase_url: str) -> dict:
    global _jwks_cache, _jwks_fetched_at
    now = time.monotonic()
    if _jwks_cache and (now - _jwks_fetched_at) < _JWKS_TTL:
        return _jwks_cache
    jwks_url = f"{supabase_url.rstrip('/')}/auth/v1/.well-known/jwks.json"
    try:
        async with httpx.AsyncClient(timeout=5) as client:
            resp = await client.get(jwks_url)
            resp.raise_for_status()
            _jwks_cache = resp.json()
            _jwks_fetched_at = now
            log.info("Fetched JWKS from %s — %d key(s)", jwks_url, len(_jwks_cache.get("keys", [])))
    except Exception as e:
        log.warning("Failed to fetch JWKS from %s: %s", jwks_url, e)
    return _jwks_cache


async def _verify_with_jwks(token: str, jwks: dict) -> dict | None:
    """Try each key in JWKS until one verifies the token."""
    for key_data in jwks.get("keys", []):
        try:
            public_key = ECAlgorithm.from_jwk(key_data)
            return pyjwt.decode(
                token, public_key,
                algorithms=["ES256", "ES384", "ES512"],
                audience="authenticated",
            )
        except pyjwt.ExpiredSignatureError:
            raise
        except Exception:
            continue
    return None


def _verify_with_hs_secret(token: str, secret: str) -> dict | None:
    """Try HS256 verification with raw and base64-decoded secret (legacy fallback)."""
    import base64
    for candidate in [secret, base64.b64decode(secret + "==")]:
        try:
            return pyjwt.decode(token, candidate, algorithms=["HS256", "HS384", "HS512"], audience="authenticated")
        except pyjwt.ExpiredSignatureError:
            raise
        except Exception:
            continue
    return None


async def verify_token(token: str) -> dict | None:
    """Return the token's claims only if its signature verifies (Supabase JWKS
    ES256, or the legacy HS256 secret). Never trusts an unverified token.
    Raises 401 for an expired token; returns None for anything else invalid."""
    settings = get_settings()
    if settings.SUPABASE_URL:
        try:
            jwks = await _get_jwks(settings.SUPABASE_URL)
            if jwks.get("keys"):
                payload = await _verify_with_jwks(token, jwks)
                if payload:
                    return payload
        except pyjwt.ExpiredSignatureError:
            raise HTTPException(status_code=401, detail="Token expired.")
        except Exception as e:
            log.warning("JWKS verification error: %s", e)

    if settings.SUPABASE_JWT_SECRET:
        try:
            payload = _verify_with_hs_secret(token, settings.SUPABASE_JWT_SECRET)
            if payload:
                return payload
        except pyjwt.ExpiredSignatureError:
            raise HTTPException(status_code=401, detail="Token expired.")
        except Exception as e:
            log.warning("HS256 verification error: %s", e)

    if not settings.SUPABASE_URL and not settings.SUPABASE_JWT_SECRET:
        log.error("No SUPABASE_URL or SUPABASE_JWT_SECRET configured: login tokens cannot be verified.")
    return None


def _bearer(request: Request) -> str | None:
    auth = request.headers.get("Authorization", "")
    return auth[len("Bearer "):] if auth.startswith("Bearer ") else None


async def get_current_user(request: Request) -> str:
    """Return user_id from a signature-verified Supabase JWT, or fall back to the
    API-key user for server-to-server calls.

    Priority:
      1. Verified Supabase JWT → real user UUID (sub claim)
      2. Valid server API key → "local-api-key-user"
      3. 401
    """
    settings = get_settings()
    api_key = request.headers.get("X-API-Key") or request.query_params.get("api_key")
    has_valid_api_key = bool(settings.API_KEY and api_key == settings.API_KEY)

    token = _bearer(request)
    if token is None:
        if has_valid_api_key:
            return "local-api-key-user"
        raise HTTPException(status_code=401, detail="Missing Authorization header.")

    payload = await verify_token(token)
    if payload and payload.get("sub"):
        return payload["sub"]

    if has_valid_api_key:
        return "local-api-key-user"
    raise HTTPException(status_code=401, detail="Invalid token.")


async def require_jwt_user(request: Request) -> str:
    """Like get_current_user but refuses API-key-only requests.
    Use on endpoints that serve user-specific library/subscription data so the
    shared 'local-api-key-user' sentinel can never leak data across visitors."""
    auth = request.headers.get("Authorization", "")
    if not auth.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Sign in required.")
    return await get_current_user(request)


async def get_current_user_email(request: Request) -> str | None:
    """Email from a signature-verified Supabase JWT; None if absent or invalid."""
    token = _bearer(request)
    if token is None:
        return None
    try:
        payload = await verify_token(token)
    except HTTPException:
        return None
    return (payload or {}).get("email")


async def get_optional_user(request: Request) -> str | None:
    """Extract authenticated user_id if valid token present, otherwise None."""
    auth = request.headers.get("Authorization", "")
    if not auth.startswith("Bearer "):
        return None
    try:
        return await get_current_user(request)
    except Exception:
        return None

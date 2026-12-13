"""Who may call what.

- Public routes: open to everyone, including signed-out guests (source proxies,
  images, source code/list, read-only settings). Browsers load several of these
  from <img> tags, which cannot send a login token.
- Everything else behind the router gate: a signature-verified Supabase login
  token, or the server API key (server-to-server only; never ship it in the app).
- Admin: a verified token whose email is in ADMIN_EMAILS, or the server API key.

The gate is off while API_KEY is unset (local development, and production until
the key is set on Render). Identity checks (verified tokens, admin) always apply.
"""
import hmac

from fastapi import HTTPException, WebSocketException, status
from starlette.requests import HTTPConnection

from app.config import get_settings
from app.core import supabase_auth

# Full route templates (including the /api prefix) that guests may call.
PUBLIC_ROUTES = frozenset({
    "/api/manga/proxy/html",
    "/api/manga/proxy/json",
    "/api/manga/image-proxy",
    "/api/manga/descramble-proxy",
    "/api/manga/asura-descramble",
    "/api/sources/builtins",
    "/api/sources/market",
    "/api/sources/code/{pkg_id}",
    "/api/sources/discovery",
    "/api/settings/",
    "/api/settings/providers",
    # Server library pages and files are opened from <img> tags and new tabs.
    "/api/library/file/{manga_title}/{filename}",
    "/api/library/image/{manga_title}/{filename}/{image_name:path}",
    "/api/library/pdf/{manga_title}/{filename}",
    "/api/library/epub/{manga_title}/{filename}",
    # Authenticates itself from the ?token= query parameter.
    "/api/downloads/ws",
})


def _presented_key(conn: HTTPConnection) -> str | None:
    return conn.headers.get("X-API-Key") or conn.query_params.get("api_key")


def has_server_key(conn: HTTPConnection) -> bool:
    expected = get_settings().API_KEY
    given = _presented_key(conn)
    return bool(expected and given and hmac.compare_digest(given.encode(), expected.encode()))


def admin_emails() -> set[str]:
    return {e.strip().lower() for e in (get_settings().ADMIN_EMAILS or "").split(",") if e.strip()}


async def verified_claims(conn: HTTPConnection) -> dict | None:
    auth = conn.headers.get("Authorization", "")
    if not auth.startswith("Bearer "):
        return None
    try:
        return await supabase_auth.verify_token(auth[len("Bearer "):])
    except HTTPException:
        return None


async def assert_admin(request: HTTPConnection) -> None:
    """Allow the server key, or a verified token whose email is an admin email."""
    if has_server_key(request):
        return
    claims = await verified_claims(request)
    email = ((claims or {}).get("email") or "").lower()
    if email and email in admin_emails():
        return
    raise HTTPException(status_code=403, detail="Administrator access required.")


async def require_client(conn: HTTPConnection) -> None:
    """Router-level gate. A wrong or stale API key is ignored, not rejected."""
    if get_settings().API_KEY is None:
        return
    route_path = getattr(conn.scope.get("route"), "path", None)
    if route_path in PUBLIC_ROUTES:
        return
    if has_server_key(conn) or await verified_claims(conn):
        return
    if conn.scope.get("type") == "websocket":
        raise WebSocketException(code=status.WS_1008_POLICY_VIOLATION, reason="Sign in required")
    raise HTTPException(status_code=401, detail="Sign in required.")

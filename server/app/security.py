"""Cabeceras de seguridad y protección CSRF para mutaciones."""

from starlette.middleware.base import BaseHTTPMiddleware, RequestResponseEndpoint
from starlette.requests import Request
from starlette.responses import JSONResponse, Response

SAFE_METHODS = {"GET", "HEAD", "OPTIONS"}

# Todo es local: ni fuentes ni scripts externos.
CSP = (
    "default-src 'self'; "
    "img-src 'self' data: blob:; "
    "style-src 'self' 'unsafe-inline'; "
    "font-src 'self' data:; "
    "script-src 'self'; "
    "connect-src 'self'; "
    "frame-ancestors 'none'; "
    "base-uri 'self'; "
    "form-action 'self'"
)


class SecurityHeadersMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next: RequestResponseEndpoint) -> Response:
        # Mutaciones de la API web exigen X-Requested-With (las cookies SameSite=Strict
        # ya bloquean CSRF entre sitios; esto cubre además formularios simples).
        if (
            request.method not in SAFE_METHODS
            and request.url.path.startswith("/api/")
            and not request.url.path.startswith("/api/kiosk/")
            and request.headers.get("x-requested-with") != "XMLHttpRequest"
        ):
            return JSONResponse(
                {"detail": "Falta la cabecera X-Requested-With."}, status_code=403
            )

        response = await call_next(request)
        h = response.headers
        h.setdefault("Content-Security-Policy", CSP)
        h.setdefault("X-Content-Type-Options", "nosniff")
        h.setdefault("X-Frame-Options", "DENY")
        h.setdefault("Referrer-Policy", "same-origin")
        h.setdefault("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
        h.setdefault("Cross-Origin-Opener-Policy", "same-origin")
        if request.url.path.startswith("/api/"):
            h.setdefault("Cache-Control", "no-store")
        return response

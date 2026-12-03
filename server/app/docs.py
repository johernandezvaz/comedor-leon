"""/api/docs (solo desarrollo) con Swagger UI local: sin CDN y sin scripts en línea, compatible con la CSP."""

from pathlib import Path

from fastapi import FastAPI
from fastapi.responses import HTMLResponse
from fastapi.staticfiles import StaticFiles

ASSETS_DIR = Path(__file__).resolve().parent / "docs_assets"
ASSETS_URL = "/api/docs/assets"

PAGE = f"""<!doctype html>
<html lang="es-MX">
<head>
  <meta charset="utf-8">
  <title>Comedor API — documentación</title>
  <link rel="icon" type="image/png" href="{ASSETS_URL}/vendor/favicon-32x32.png">
  <link rel="stylesheet" href="{ASSETS_URL}/vendor/swagger-ui.css">
</head>
<body>
  <div id="swagger-ui"></div>
  <script src="{ASSETS_URL}/vendor/swagger-ui-bundle.js"></script>
  <script src="{ASSETS_URL}/init.js"></script>
</body>
</html>"""

MISSING = """<!doctype html><html lang="es-MX"><meta charset="utf-8"><title>Documentación</title>
<body style="font-family:sans-serif;padding:24px"><h1>Swagger UI no está copiado</h1>
<p>Ejecuta <code>pnpm install</code> (o <code>node scripts/vendor-swagger.mjs</code>) en la raíz del repositorio.</p>
</body></html>"""


def mount_docs(app: FastAPI) -> None:
    app.mount(ASSETS_URL, StaticFiles(directory=ASSETS_DIR), name="docs-assets")

    @app.get("/api/docs", include_in_schema=False)
    async def docs() -> HTMLResponse:
        if not (ASSETS_DIR / "vendor" / "swagger-ui-bundle.js").is_file():
            return HTMLResponse(MISSING, status_code=503)
        return HTMLResponse(PAGE)

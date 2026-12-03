"""Sirve el build estático de la administración con fallback a index.html."""

from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse, HTMLResponse

NOT_BUILT = """<!doctype html><html lang="es-MX"><meta charset="utf-8">
<title>Comedor</title><body style="font-family:sans-serif;padding:24px">
<h1>Administración no compilada</h1>
<p>Ejecuta <code>pnpm build:admin</code> en la raíz del repositorio.</p></body></html>"""


def mount_spa(app: FastAPI, static_dir: Path) -> None:
    root = static_dir.resolve()

    @app.get("/{full_path:path}", include_in_schema=False, response_model=None)
    async def spa(full_path: str) -> FileResponse | HTMLResponse:
        # La API nunca cae al SPA: una ruta /api inexistente es 404 real.
        if full_path == "api" or full_path.startswith("api/"):
            raise HTTPException(status_code=404, detail="No encontrado")

        if full_path:
            candidate = (root / full_path).resolve()
            # Evita salir de static_dir con "../"
            if candidate.is_relative_to(root) and candidate.is_file():
                cache = (
                    "public, max-age=31536000, immutable"
                    if full_path.startswith("assets/")
                    else "no-cache"
                )
                return FileResponse(candidate, headers={"Cache-Control": cache})

        index = root / "index.html"
        if index.is_file():
            return FileResponse(index, headers={"Cache-Control": "no-cache"})
        return HTMLResponse(NOT_BUILT, status_code=503)

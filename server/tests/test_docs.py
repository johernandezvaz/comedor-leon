import re
from pathlib import Path

import httpx

from app.config import Settings
from app.docs import ASSETS_DIR
from app.main import create_app


def _client(env: str, tmp_path: Path) -> httpx.AsyncClient:
    app = create_app(Settings(env=env, static_dir=tmp_path))  # type: ignore[arg-type]
    return httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test")


async def test_docs_sin_cdn_ni_scripts_en_linea(tmp_path: Path) -> None:
    async with _client("development", tmp_path) as c:
        r = await c.get("/api/docs")
        if not (ASSETS_DIR / "vendor" / "swagger-ui-bundle.js").is_file():
            assert r.status_code == 503  # falta `pnpm install`
            return
        assert r.status_code == 200
        html = r.text
        # Nada desde internet: la PC del comedor puede no tener red y la CSP solo permite 'self'.
        assert "http://" not in html and "https://" not in html
        # Ningún <script> con contenido en línea.
        assert re.findall(r"<script(?![^>]*\bsrc=)[^>]*>", html) == []
        for src in re.findall(r'(?:src|href)="([^"]+)"', html):
            assert (await c.get(src)).status_code == 200, src
        init = await c.get("/api/docs/assets/init.js")
        assert "X-Requested-With" in init.text
        assert (await c.get("/api/openapi.json")).status_code == 200


async def test_docs_no_existen_fuera_de_desarrollo(tmp_path: Path) -> None:
    async with _client("production", tmp_path) as c:
        assert (await c.get("/api/docs")).status_code == 404
        assert (await c.get("/api/openapi.json")).status_code == 404

"""Arranca uvicorn con la configuración de Settings.

Usar `python -m app.serve` en lugar de `uvicorn app.main:app` directamente: en Windows,
uvicorn con un solo worker usa ProactorEventLoop, que psycopg async no soporta.
Aquí se fuerza SelectorEventLoop en todas las plataformas.
"""

import argparse
import asyncio
import uvicorn

from app.config import get_settings


def selector_loop() -> asyncio.AbstractEventLoop:
    """Fábrica de loop para uvicorn (`loop="app.serve:selector_loop"`): uvicorn la llama
    directamente para crear el loop, en cada worker."""
    return asyncio.SelectorEventLoop()


def main() -> None:
    parser = argparse.ArgumentParser(description="Servidor del comedor")
    parser.add_argument("--reload", action="store_true", help="Recarga en caliente (desarrollo)")
    args = parser.parse_args()

    s = get_settings()
    uvicorn.run(
        "app.main:app",
        host=s.host,
        port=s.port,
        workers=None if args.reload else s.workers,
        reload=args.reload,
        loop="app.serve:selector_loop",
        proxy_headers=False,
        server_header=False,
    )


if __name__ == "__main__":
    main()

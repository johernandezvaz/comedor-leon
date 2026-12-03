import argparse
import asyncio
import sys

import uvicorn

from app.config import Settings, get_settings


def selector_loop() -> asyncio.AbstractEventLoop:
    # psycopg async no soporta el ProactorEventLoop de Windows.
    return asyncio.SelectorEventLoop()


def startup_notes(s: Settings, reload: bool) -> list[str]:
    """Avisos de arranque: dónde escucha, en qué modo y qué falta para producción."""
    notes = [f"Comedor: API y panel en http://{s.host}:{s.port}  (ENV={s.env}, "
             f"{'recarga en caliente' if reload else f'{s.workers} worker(s)'})"]
    if not (s.static_dir / "index.html").is_file():
        notes.append(f"AVISO: falta el panel compilado en {s.static_dir}. Ejecute: pnpm build:admin")
    if not reload and s.env != "production":
        notes.append("AVISO: ENV no es 'production' en server/.env (se exponen /api/docs y datos de prueba en el seed).")
    return notes


def main() -> None:
    parser = argparse.ArgumentParser(description="Servidor del comedor")
    parser.add_argument("--reload", action="store_true", help="Recarga en caliente (desarrollo)")
    args = parser.parse_args()

    s = get_settings()
    for line in startup_notes(s, args.reload):
        print(line, file=sys.stderr, flush=True)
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

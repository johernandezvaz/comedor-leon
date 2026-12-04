import argparse
import asyncio
import getpass
import sys

from app.config import get_settings
from app.db import make_engine, make_sessionmaker
from app.errors import BusinessError
from app.services.admins import create_admin


def _ask(prompt: str) -> str:
    first = getpass.getpass(prompt)
    if getpass.getpass("Repítelo: ") != first:
        sys.exit("No coinciden. No se creó el usuario.")
    return first


async def _create(username: str, full_name: str, role: str, password: str, pin: str | None) -> None:
    engine = make_engine(get_settings())
    try:
        async with make_sessionmaker(engine)() as db:
            await create_admin(db, username=username, full_name=full_name, role=role,
                               password=password, pin=pin, must_change=True)
            await db.commit()
    finally:
        await engine.dispose()


def main() -> None:
    parser = argparse.ArgumentParser(description="Crear un usuario del panel del comedor")
    parser.add_argument("usuario", help="Con el que inicia sesión (p. ej. un correo)")
    parser.add_argument("nombre", help="Nombre completo, entre comillas")
    parser.add_argument("--rol", choices=["ADMIN", "VIEWER"], default="ADMIN")
    args = parser.parse_args()

    password = _ask("Contraseña temporal (mínimo 8 caracteres): ")
    if len(password) < 8:
        sys.exit("La contraseña debe tener al menos 8 caracteres.")
    pin = _ask("PIN para autorizar visitantes (4 a 6 dígitos): ") if args.rol == "ADMIN" else None

    try:
        asyncio.run(_create(args.usuario, args.nombre, args.rol, password, pin))
    except BusinessError as e:
        sys.exit(f"No se creó el usuario: {e.message}")
    print(f"Usuario '{args.usuario.strip()}' creado ({args.rol}). Deberá cambiar la contraseña al entrar.")


if __name__ == "__main__":
    main()

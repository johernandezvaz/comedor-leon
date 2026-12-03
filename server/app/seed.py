"""Datos iniciales: `python -m app.seed` (idempotente).

- Siempre: turnos default, ajustes default y el admin inicial (admin / admin123 / PIN 1234,
  con cambio obligatorio en el primer login) si todavía no hay administradores.
- Solo si ENV=development: 30 empleados de prueba (si la tabla está vacía).
"""

import asyncio
from datetime import datetime

from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.clock import system_clock
from app.config import Settings, get_settings
from app.db import make_engine, make_sessionmaker
from app.models import Admin, Employee, Shift
from app.services import settings_store
from app.services.admins import create_admin
from app.services.shifts import DEFAULT_SHIFTS

INITIAL_ADMIN = {"username": "admin", "password": "admin123", "pin": "1234", "full_name": "Administrador"}

DEV_DEPARTMENTS = ["Producción", "Mantenimiento", "Calidad", "Almacén", "Recursos Humanos", "Logística"]
DEV_NAMES = [
    "Juan Pérez García", "María López Hernández", "José Martínez Ruiz", "Ana Sánchez Torres",
    "Luis Ramírez Flores", "Carmen Gómez Díaz", "Jorge Hernández Cruz", "Laura Morales Vega",
    "Miguel Jiménez Reyes", "Sofía Castillo Ortiz", "Ricardo Vargas Mendoza", "Patricia Romero Silva",
    "Fernando Herrera Castro", "Gabriela Medina Ríos", "Alejandro Aguilar Núñez", "Verónica Navarro Luna",
    "Roberto Domínguez Rojas", "Diana Guerrero Campos", "Héctor Salazar Peña", "Adriana Cortés Fuentes",
    "Sergio Estrada Ibarra", "Claudia Delgado Soto", "Raúl Contreras León", "Mónica Espinoza Rangel",
    "Arturo Valdez Juárez", "Leticia Ponce Ávila", "Eduardo Cervantes Mora", "Rosa Maldonado Lara",
    "Óscar Figueroa Cabrera", "Silvia Benítez Acosta",
]


async def seed_base(db: AsyncSession) -> None:
    for code, label, start, end, order in DEFAULT_SHIFTS:
        await db.execute(
            insert(Shift)
            .values(code=code, label=label, start_time=start, end_time=end, enabled=True, sort_order=order)
            .on_conflict_do_nothing()
        )
    await settings_store.ensure_defaults(db)
    if not await db.scalar(select(func.count()).select_from(Admin)):
        await create_admin(
            db, username=INITIAL_ADMIN["username"], full_name=INITIAL_ADMIN["full_name"], role="ADMIN",
            password=INITIAL_ADMIN["password"], pin=INITIAL_ADMIN["pin"], must_change=True,
        )


async def seed_dev_employees(db: AsyncSession, now: datetime) -> int:
    if await db.scalar(select(func.count()).select_from(Employee)):
        return 0
    for i, name in enumerate(DEV_NAMES):
        db.add(
            Employee(
                employee_number=str(1001 + i), full_name=name,
                department=DEV_DEPARTMENTS[i % len(DEV_DEPARTMENTS)],
                # Algunos inactivos para probar el rechazo en el kiosko.
                status="INACTIVE" if i in (7, 21) else "ACTIVE",
                created_at=now, updated_at=now,
            )
        )
    return len(DEV_NAMES)


async def run(settings: Settings) -> None:
    engine = make_engine(settings)
    try:
        async with make_sessionmaker(engine)() as db:
            await seed_base(db)
            added = await seed_dev_employees(db, system_clock().now()) if settings.is_dev else 0
            await db.commit()
        print("Seed aplicado: turnos, ajustes y admin inicial.")
        if added:
            print(f"Empleados de prueba: {added} (1001–{1000 + added}).")
    finally:
        await engine.dispose()


if __name__ == "__main__":
    # SelectorEventLoop: psycopg async no funciona con el ProactorEventLoop de Windows.
    asyncio.run(run(get_settings()), loop_factory=asyncio.SelectorEventLoop)

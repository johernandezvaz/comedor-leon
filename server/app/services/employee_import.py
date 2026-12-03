"""Importación de empleados desde CSV o Excel (.xlsx).

Dos pasos, sin estado en el servidor:
1. `preview`: lee el archivo y clasifica cada fila en NEW / UPDATE / UNCHANGED / ERROR.
2. `apply`: recibe las filas (ya leídas) y las vuelve a validar contra la BD antes de guardar,
   por si algo cambió entre la vista previa y la confirmación.

Columnas: número, nombre, departamento (encabezado opcional; sin él se toma ese orden).
La importación nunca da de baja ni reactiva: solo crea o actualiza nombre/departamento.
"""

import csv
import io
import unicodedata
from dataclasses import dataclass, field
from typing import Literal

from openpyxl import load_workbook
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.clock import Clock
from app.errors import ValidationFailed
from app.models import Employee
from app.services import settings_store
from app.services.employees import normalize_employee_number

MAX_BYTES = 5 * 1024 * 1024
MAX_ROWS = 5000

Action = Literal["NEW", "UPDATE", "UNCHANGED", "ERROR"]

_HEADERS: dict[str, tuple[str, ...]] = {
    "employee_number": ("numero", "numero de empleado", "num", "no", "no empleado", "no. empleado",
                        "empleado", "nomina", "numero de nomina", "clave"),
    "full_name": ("nombre", "nombre completo", "empleado nombre"),
    "department": ("departamento", "depto", "depto.", "area"),
}


@dataclass
class ImportRow:
    row: int  # número de fila en el archivo (1 = primera fila)
    employee_number: str
    full_name: str
    department: str
    action: Action = "ERROR"
    errors: list[str] = field(default_factory=list)
    employee_id: int | None = None


@dataclass
class ImportSummary:
    new: int = 0
    update: int = 0
    unchanged: int = 0
    error: int = 0


def _fold(text: str) -> str:
    """Minúsculas, sin acentos ni espacios extra (para reconocer encabezados)."""
    nfkd = unicodedata.normalize("NFKD", text)
    plain = "".join(c for c in nfkd if not unicodedata.combining(c))
    return " ".join(plain.lower().replace("_", " ").split())


def _cell(value: object) -> str:
    """Excel entrega números como int/float: 1001.0 → '1001'."""
    if value is None:
        return ""
    if isinstance(value, bool):
        return str(value)
    if isinstance(value, float) and value.is_integer():
        return str(int(value))
    return " ".join(str(value).split())


def _read_csv(data: bytes) -> list[list[str]]:
    try:
        text = data.decode("utf-8-sig")
    except UnicodeDecodeError:
        # Excel en Windows guarda CSV en ANSI (cp1252) por defecto.
        text = data.decode("cp1252", errors="replace")
    sample = text[:4096]
    try:
        dialect: type[csv.Dialect] | csv.Dialect = csv.Sniffer().sniff(sample, delimiters=",;\t")
    except csv.Error:
        dialect = csv.excel
    return [[_cell(c) for c in row] for row in csv.reader(io.StringIO(text), dialect)]


def _read_xlsx(data: bytes) -> list[list[str]]:
    try:
        wb = load_workbook(io.BytesIO(data), read_only=True, data_only=True)
    except Exception as exc:  # openpyxl lanza varios tipos según el daño del archivo
        raise ValidationFailed("No se pudo leer el archivo de Excel.", field="file") from exc
    try:
        ws = wb.worksheets[0]
        rows: list[list[str]] = []
        for values in ws.iter_rows(values_only=True):
            rows.append([_cell(v) for v in values])
            if len(rows) > MAX_ROWS + 1:
                break
        return rows
    finally:
        wb.close()


def read_table(filename: str, data: bytes) -> list[list[str]]:
    if len(data) > MAX_BYTES:
        raise ValidationFailed("El archivo excede 5 MB.", field="file")
    name = filename.lower()
    if name.endswith(".xlsx"):
        return _read_xlsx(data)
    if name.endswith(".csv") or name.endswith(".txt"):
        return _read_csv(data)
    if name.endswith(".xls"):
        raise ValidationFailed("Formato .xls antiguo: guárdelo como .xlsx o .csv.", field="file")
    raise ValidationFailed("Use un archivo .csv o .xlsx.", field="file")


def _column_map(header: list[str]) -> dict[str, int] | None:
    """Índice de cada columna si la fila parece encabezado; None si no lo es."""
    folded = [_fold(h) for h in header]
    found: dict[str, int] = {}
    for key, names in _HEADERS.items():
        for i, h in enumerate(folded):
            if h in names and i not in found.values():
                found[key] = i
                break
    if not found:
        return None
    missing = [k for k in _HEADERS if k not in found]
    if missing:
        labels = {"employee_number": "número", "full_name": "nombre", "department": "departamento"}
        raise ValidationFailed(
            "Falta la columna: " + ", ".join(labels[m] for m in missing) + ".", field="file"
        )
    return found


def parse_rows(table: list[list[str]]) -> list[ImportRow]:
    """Convierte la tabla en filas (sin validar contra la BD). Ignora filas vacías."""
    if not table:
        raise ValidationFailed("El archivo está vacío.", field="file")
    columns = _column_map(table[0])
    start = 1 if columns is not None else 0
    cols = columns or {"employee_number": 0, "full_name": 1, "department": 2}
    rows: list[ImportRow] = []
    for idx, raw in enumerate(table[start:], start=start + 1):
        if not any(c.strip() for c in raw):
            continue

        def get(key: str, raw: list[str] = raw) -> str:
            i = cols[key]
            return raw[i].strip() if i < len(raw) else ""

        rows.append(ImportRow(idx, get("employee_number"), get("full_name"), get("department")))
    if not rows:
        raise ValidationFailed("El archivo no tiene filas de empleados.", field="file")
    if len(rows) > MAX_ROWS:
        raise ValidationFailed(f"Máximo {MAX_ROWS:,} filas por archivo.", field="file")
    return rows


async def classify(db: AsyncSession, rows: list[ImportRow]) -> tuple[list[ImportRow], ImportSummary]:
    """Valida cada fila y decide qué pasaría: alta, actualización, sin cambios o error."""
    visitor = str(await settings_store.get(db, "visitor_number"))
    existing = {
        e.employee_number: e for e in await db.scalars(select(Employee))
    }
    seen: dict[str, int] = {}
    summary = ImportSummary()
    for r in rows:
        r.errors, r.employee_id = [], None
        r.full_name = " ".join(r.full_name.split())
        r.department = " ".join(r.department.split())
        try:
            r.employee_number = normalize_employee_number(r.employee_number)
        except ValidationFailed as exc:
            r.errors.append(exc.message)
        else:
            if r.employee_number == visitor:
                r.errors.append("Número reservado para visitantes.")
            elif r.employee_number in seen:
                r.errors.append(f"Número repetido en el archivo (fila {seen[r.employee_number]}).")
            else:
                seen[r.employee_number] = r.row
        if not r.full_name:
            r.errors.append("Falta el nombre.")
        elif len(r.full_name) > 160:
            r.errors.append("Nombre demasiado largo.")
        if not r.department:
            r.errors.append("Falta el departamento.")
        elif len(r.department) > 100:
            r.errors.append("Departamento demasiado largo.")

        if r.errors:
            r.action = "ERROR"
            summary.error += 1
            continue
        emp = existing.get(r.employee_number)
        if emp is None:
            r.action = "NEW"
            summary.new += 1
        else:
            r.employee_id = emp.id
            if emp.full_name == r.full_name and emp.department == r.department:
                r.action = "UNCHANGED"
                summary.unchanged += 1
            else:
                r.action = "UPDATE"
                summary.update += 1
    return rows, summary


async def apply(db: AsyncSession, clock: Clock, rows: list[ImportRow]) -> tuple[list[ImportRow], ImportSummary]:
    """Revalida y guarda en la transacción actual (el llamador hace commit). Las filas con error se omiten."""
    rows, summary = await classify(db, rows)
    now = clock.now()
    for r in rows:
        if r.action == "NEW":
            db.add(Employee(employee_number=r.employee_number, full_name=r.full_name, department=r.department,
                            status="ACTIVE", created_at=now, updated_at=now))
        elif r.action == "UPDATE" and r.employee_id is not None:
            emp = await db.get(Employee, r.employee_id)
            assert emp is not None
            emp.full_name, emp.department, emp.updated_at = r.full_name, r.department, now
    await db.flush()
    return rows, summary

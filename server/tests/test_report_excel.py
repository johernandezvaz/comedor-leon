import io
import zipfile
from datetime import date, datetime, time
from pathlib import Path

import pytest
from fastapi import FastAPI
from httpx import AsyncClient
from openpyxl import load_workbook
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.clock import FixedClock
from app.config import Settings
from app.models import AuditLog
from app.services import excel_report

from .conftest import JEFE, VIEWER, Kiosk, login
from .test_reports import _scenario

PARAMS = {"date_from": "2026-09-15", "date_to": "2026-09-17"}
XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"


def _find_row(ws, first_value: object) -> int:  # type: ignore[no-untyped-def]
    for row in ws.iter_rows(min_col=1, max_col=1):
        if row[0].value == first_value:
            return row[0].row
    raise AssertionError(f"No hay fila que empiece con {first_value!r}")


async def _download(client: AsyncClient, params: dict[str, str]):  # type: ignore[no-untyped-def]
    r = await client.get("/api/reports/export.xlsx", params=params)
    assert r.status_code == 200, r.text
    return r, load_workbook(io.BytesIO(r.content))


async def test_excel_completo(app: FastAPI, client: AsyncClient, kiosk: Kiosk, clock: FixedClock, db: AsyncSession) -> None:
    await _scenario(app, kiosk, clock)
    clock.set(datetime(2026, 9, 18, 9, 30))
    await login(client, JEFE["username"], JEFE["password"])
    r, wb = await _download(client, PARAMS)

    assert r.headers["content-type"] == XLSX
    assert 'filename="Comedor_Reporte_2026-09-15_a_2026-09-17.xlsx"' in r.headers["content-disposition"]
    assert wb.sheetnames == ["Resumen", "Por fecha", "Por empleado"]

    # Resumen: encabezado, rango, fecha de generación y totales con visitantes.
    res = wb["Resumen"]
    assert res["C1"].value == "COMEDOR DEMO"
    assert res["C2"].value == "Reporte del comedor"
    assert res.cell(_find_row(res, "Rango de fechas"), 2).value == "15/09/2026 a 17/09/2026"
    assert res.cell(_find_row(res, "Generado"), 2).value == "18/09/2026 09:30 AM"
    assert res.cell(_find_row(res, "Generado por"), 2).value == "Jefe de Servicios"
    assert res.cell(_find_row(res, "Filtros"), 2).value == "Ninguno (todos los registros)"
    totals = {res.cell(_find_row(res, k), 1).value: res.cell(_find_row(res, k), 2).value
              for k in ("Total", "Desayunos", "Comidas", "Cenas", "de ellos, visitantes")}
    assert totals == {"Total": 7, "Desayunos": 3, "Comidas": 1, "Cenas": 3, "de ellos, visitantes": 3}
    # Logo incrustado tal cual (openpyxl no lee imágenes sin Pillow: se revisa el zip).
    with zipfile.ZipFile(io.BytesIO(r.content)) as z:
        media = [n for n in z.namelist() if n.startswith("xl/media/")]
        assert len(media) == 3  # una franja con logo por hoja
        assert z.read(media[0])[:4] == bytes([0x89]) + b"PNG"

    # Por fecha: un renglón por día (incluye días en cero) + total.
    pf = wb["Por fecha"]
    head = _find_row(pf, "Fecha")
    data = [[c.value for c in row] for row in pf.iter_rows(min_row=head + 1, max_row=head + 4)]
    assert data == [
        [datetime(2026, 9, 15), 6, 3, 1, 2, 3],
        [datetime(2026, 9, 16), 1, 0, 0, 1, 0],
        [datetime(2026, 9, 17), 0, 0, 0, 0, 0],
        ["Total", 7, 3, 1, 3, 3],
    ]
    assert pf.cell(head + 1, 1).number_format == "DD/MM/YYYY"
    assert pf.freeze_panes == f"A{head + 1}"

    # Por empleado: detalle cronológico; visitantes como VISITANTE con quién autorizó.
    pe = wb["Por empleado"]
    head = _find_row(pe, "Número")
    assert [c.value for c in pe[head]] == ["Número", "Nombre", "Departamento", "Fecha", "Hora", "Turno", "Folio",
                                          "Autorizado por"]
    rows = [[c.value for c in row] for row in pe.iter_rows(min_row=head + 1, max_row=pe.max_row)]
    assert len(rows) == 7
    first, visitor = rows[0], rows[2]
    assert first[:3] == [1001, "Ana", "Calidad"]
    assert first[3] == datetime(2026, 9, 15) and first[4] == time(7, 0)  # hora local, no UTC
    assert first[5:7] == ["Desayuno", "202609150001"]
    assert visitor[:3] == ["VISITANTE", "Auditor", None]
    assert visitor[7] == "Jefe de Servicios"
    assert pe.cell(head + 1, 5).number_format == "hh:mm AM/PM"
    assert pe.auto_filter.ref == f"A{head}:H{head + 7}"
    assert pe.print_title_rows == f"${head}:${head}"

    # Queda en bitácora.
    log = (await db.scalars(select(AuditLog).where(AuditLog.action == "export"))).one()
    assert log.details["rows"] == 7


async def test_excel_con_filtros_y_viewer(app: FastAPI, client: AsyncClient, kiosk: Kiosk, clock: FixedClock) -> None:
    await _scenario(app, kiosk, clock)
    await login(client, VIEWER["username"], VIEWER["password"])  # VIEWER puede exportar
    _, wb = await _download(client, {**PARAMS, "type": "VISITOR", "shift_code": "CENA"})
    res = wb["Resumen"]
    assert res.cell(_find_row(res, "Filtro: Turno"), 2).value == "Cena"
    assert res.cell(_find_row(res, "Filtro: Tipo"), 2).value == "Visitantes"
    assert res.cell(_find_row(res, "Total"), 2).value == 2
    pe = wb["Por empleado"]
    head = _find_row(pe, "Número")
    assert pe.max_row == head + 2


async def test_excel_sin_registros(client: AsyncClient) -> None:
    await login(client, JEFE["username"], JEFE["password"])
    _, wb = await _download(client, PARAMS)
    pe = wb["Por empleado"]
    assert pe.cell(_find_row(pe, "Número") + 1, 1).value == "Sin registros con estos filtros."


async def test_excel_requiere_sesion_y_rango_valido(client: AsyncClient) -> None:
    assert (await client.get("/api/reports/export.xlsx", params=PARAMS)).status_code == 401
    await login(client, JEFE["username"], JEFE["password"])
    bad = await client.get("/api/reports/export.xlsx", params={"date_from": "2026-09-30", "date_to": "2026-09-01"})
    assert bad.status_code == 422 and bad.json()["field"] == "date_to"


def test_logo_sin_pillow(tmp_path: Path) -> None:
    # Si falta el logo, el reporte sale igual (sin imagen).
    assert excel_report.load_logo(tmp_path / "no-existe.png") is None
    (tmp_path / "x.png").write_bytes(b"no es png")
    assert excel_report.load_logo(tmp_path / "x.png") is None
    logo = excel_report.load_logo(Path(__file__).resolve().parents[2] / "public" / "safe-demo_logo-blc-Photoroom.png")
    assert logo is not None
    assert excel_report.png_size(logo) == (750, 520)
    img = excel_report.PngImage(logo, height_px=62)
    assert (img.width, img.height) == (89, 62)
    assert img._data() == logo  # noqa: SLF001
    # El logo por defecto del reporte es la copia reducida (pocos KB por hoja).
    small = excel_report.load_logo(Settings().report_logo_path)
    assert small is not None and len(small) < 100_000
    assert excel_report.png_size(small) == (268, 186)


def test_nombre_de_archivo() -> None:
    assert excel_report.filename(date(2026, 1, 5), date(2026, 2, 1)) == "Comedor_Reporte_2026-01-05_a_2026-02-01.xlsx"


@pytest.mark.parametrize("value", [datetime(2026, 9, 15, 13, 5)])
def test_formato_fecha_hora(value: datetime) -> None:
    assert excel_report._dt(value) == "15/09/2026 01:05 PM"  # noqa: SLF001

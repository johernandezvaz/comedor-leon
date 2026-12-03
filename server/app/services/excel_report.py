"""Reporte del comedor en Excel (.xlsx) con openpyxl.

Hojas: Resumen (encabezado con logo, rango, fecha de generación, filtros y totales),
Por fecha (una fila por día) y Por empleado (detalle de cada registro; visitantes como VISITANTE).
Las fechas y horas se guardan como valores de Excel con formato DD/MM/YYYY y hh:mm AM/PM.
"""

import io
import struct
from dataclasses import dataclass, field
from datetime import date, datetime
from pathlib import Path
from zoneinfo import ZoneInfo

from openpyxl import Workbook
from openpyxl.drawing.image import Image
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.worksheet import Worksheet

from app.services.reports import DayTotals, RecordRow

# Colores de design/DESIGN.md (en el Excel no hay Tailwind; mismos valores que el preset).
PRIMARY = "0E254E"
ON_PRIMARY = "FFFFFF"
INK = "111827"
INK_MUTE = "5B6474"
CANVAS_SOFT = "F3F4F7"
HAIRLINE = "D4D7DE"
VISITOR = "0E7490"

SHIFT_LABEL = {"DESAYUNO": "Desayuno", "COMIDA": "Comida", "CENA": "Cena"}
DATE_FMT = "DD/MM/YYYY"
TIME_FMT = "hh:mm AM/PM"
INT_FMT = "#,##0"

_THIN = Side(style="thin", color=HAIRLINE)
_BORDER = Border(left=_THIN, right=_THIN, top=_THIN, bottom=_THIN)
_HEAD_FILL = PatternFill("solid", fgColor=PRIMARY)
_SOFT_FILL = PatternFill("solid", fgColor=CANVAS_SOFT)
_FONT = "Calibri"


@dataclass
class ReportMeta:
    company_title: str
    date_from: date
    date_to: date
    generated_at: datetime  # con zona
    generated_by: str
    filters: list[tuple[str, str]] = field(default_factory=list)
    logo_png: bytes | None = None


def filename(date_from: date, date_to: date) -> str:
    return f"Comedor_Reporte_{date_from.isoformat()}_a_{date_to.isoformat()}.xlsx"


def _d(value: date) -> str:
    return value.strftime("%d/%m/%Y")


def _dt(value: datetime) -> str:
    hour = value.strftime("%I:%M %p")
    return f"{_d(value)} {hour}"


# --- logo sin Pillow ------------------------------------------------------------


def png_size(data: bytes) -> tuple[int, int]:
    """Ancho y alto de un PNG leyendo su cabecera IHDR."""
    if data[:8] != b"\x89PNG\r\n\x1a\n" or data[12:16] != b"IHDR":
        raise ValueError("No es un PNG válido")
    width, height = struct.unpack(">II", data[16:24])
    return width, height


class PngImage(Image):
    """Imagen PNG para openpyxl sin depender de Pillow: se incrusta el archivo tal cual."""

    # No llama a super().__init__: ese constructor abre la imagen con Pillow.
    def __init__(self, data: bytes, height_px: int) -> None:
        w, h = png_size(data)
        self.ref = io.BytesIO(data)
        self.format = "png"
        self.height = height_px
        self.width = round(w * height_px / h)
        self.anchor = "A1"
        self._bytes = data

    def _data(self) -> bytes:
        return self._bytes


def load_logo(path: Path) -> bytes | None:
    try:
        data = path.read_bytes()
        png_size(data)
        return data
    except (OSError, ValueError):
        return None  # el reporte sale igual, sin logo


# --- utilidades de formato ---------------------------------------------------------


def _band(ws: Worksheet, meta: ReportMeta, title: str, last_col: int) -> int:
    """Franja marina con logo y título en las filas 1–3. Devuelve la primera fila libre."""
    for row in range(1, 4):
        ws.row_dimensions[row].height = 22
        for col in range(1, last_col + 1):
            ws.cell(row=row, column=col).fill = _HEAD_FILL
    text_col = 3 if meta.logo_png else 1
    c = ws.cell(row=1, column=text_col, value=meta.company_title)
    c.font = Font(name=_FONT, size=9, bold=True, color="A9B6CC")
    c = ws.cell(row=2, column=text_col, value=title)
    c.font = Font(name=_FONT, size=16, bold=True, color=ON_PRIMARY)
    c = ws.cell(row=3, column=text_col, value=f"Del {_d(meta.date_from)} al {_d(meta.date_to)}")
    c.font = Font(name=_FONT, size=10, color=ON_PRIMARY)
    if meta.logo_png:
        img = PngImage(meta.logo_png, height_px=62)
        img.anchor = "A1"
        ws.add_image(img)
    return 5


def _header(ws: Worksheet, row: int, labels: list[str], widths: list[float]) -> None:
    for i, (label, width) in enumerate(zip(labels, widths, strict=True), start=1):
        c = ws.cell(row=row, column=i, value=label)
        c.font = Font(name=_FONT, bold=True, color=ON_PRIMARY, size=10)
        c.fill = _HEAD_FILL
        c.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
        c.border = _BORDER
        ws.column_dimensions[get_column_letter(i)].width = width
    ws.row_dimensions[row].height = 24


def _style_body(ws: Worksheet, first: int, last: int, cols: int, *, zebra: bool = True) -> None:
    for r in range(first, last + 1):
        fill = _SOFT_FILL if zebra and (r - first) % 2 == 1 else None
        for col in range(1, cols + 1):
            c = ws.cell(row=r, column=col)
            c.border = _BORDER
            c.font = Font(name=_FONT, size=10, color=INK, bold=c.font.bold, italic=c.font.italic)
            if fill:
                c.fill = fill


def _print_setup(ws: Worksheet, header_row: int | None, landscape: bool) -> None:
    ws.page_setup.orientation = "landscape" if landscape else "portrait"
    ws.page_setup.paperSize = ws.PAPERSIZE_LETTER
    ws.page_setup.fitToWidth = 1
    ws.page_setup.fitToHeight = 0
    ws.sheet_properties.pageSetUpPr.fitToPage = True
    if header_row is not None:
        ws.print_title_rows = f"{header_row}:{header_row}"  # encabezado en cada hoja impresa
    ws.print_options.horizontalCentered = True
    ws.page_margins.left = ws.page_margins.right = 0.4
    ws.oddFooter.right.text = "Página &P de &N"
    ws.oddFooter.right.size = 8


# --- hojas ----------------------------------------------------------------------


def _summary_sheet(ws: Worksheet, meta: ReportMeta, days: list[DayTotals], totals: DayTotals, n_rows: int) -> None:
    ws.title = "Resumen"
    ws.sheet_view.showGridLines = False
    ws.column_dimensions["A"].width = 26
    ws.column_dimensions["B"].width = 16
    for col in "CDE":
        ws.column_dimensions[col].width = 14
    row = _band(ws, meta, "Reporte del comedor", 5)

    def label_value(label: str, value: object, *, fmt: str | None = None, bold: bool = False) -> None:
        nonlocal row
        a = ws.cell(row=row, column=1, value=label)
        a.font = Font(name=_FONT, size=10, color=INK_MUTE)
        b = ws.cell(row=row, column=2, value=value)
        b.font = Font(name=_FONT, size=10, color=INK, bold=bold)
        b.alignment = Alignment(horizontal="left")
        if fmt:
            b.number_format = fmt
        row += 1

    label_value("Rango de fechas", f"{_d(meta.date_from)} a {_d(meta.date_to)}", bold=True)
    label_value("Generado", _dt(meta.generated_at))
    label_value("Generado por", meta.generated_by)
    if meta.filters:
        for name, value in meta.filters:
            label_value(f"Filtro: {name}", value)
    else:
        label_value("Filtros", "Ninguno (todos los registros)")
    row += 1

    head = row
    _header(ws, head, ["Concepto", "Registros"], [26, 16])
    lines: list[tuple[str, int, bool]] = [
        ("Total", totals.total, True),
        ("Desayunos", totals.desayuno, False),
        ("Comidas", totals.comida, False),
        ("Cenas", totals.cena, False),
        ("de ellos, visitantes", totals.visitors, False),
    ]
    for i, (label, value, bold) in enumerate(lines, start=head + 1):
        ws.cell(row=i, column=1, value=label).font = Font(name=_FONT, size=10, bold=bold)
        c = ws.cell(row=i, column=2, value=value)
        c.number_format = INT_FMT
        c.font = Font(name=_FONT, size=10, bold=bold)
    _style_body(ws, head + 1, head + len(lines), 2, zebra=False)
    ws.cell(row=head + 5, column=1).font = Font(name=_FONT, size=10, italic=True, color=VISITOR)
    row = head + len(lines) + 2

    days_with = sum(1 for d in days if d.total > 0)
    label_value("Días en el rango", len(days), fmt=INT_FMT)
    label_value("Días con registros", days_with, fmt=INT_FMT)
    label_value("Promedio por día con registros", round(totals.total / days_with, 1) if days_with else 0, fmt="#,##0.0")
    row += 1
    note = ws.cell(row=row, column=1, value=(
        f"Detalle en las hojas «Por fecha» ({len(days)} días) y «Por empleado» ({n_rows:,} registros)."
    ))
    note.font = Font(name=_FONT, size=9, italic=True, color=INK_MUTE)
    _print_setup(ws, None, landscape=False)


def _by_date_sheet(ws: Worksheet, meta: ReportMeta, days: list[DayTotals], totals: DayTotals) -> None:
    ws.sheet_view.showGridLines = False
    row = _band(ws, meta, "Reporte por fecha", 6)
    labels = ["Fecha", "Total", "Desayunos", "Comidas", "Cenas", "Visitantes"]
    _header(ws, row, labels, [14, 12, 12, 12, 12, 12])
    head = row
    for i, d in enumerate(days, start=head + 1):
        c = ws.cell(row=i, column=1, value=d.service_date)
        c.number_format = DATE_FMT
        c.alignment = Alignment(horizontal="center")
        for col, value in enumerate((d.total, d.desayuno, d.comida, d.cena, d.visitors), start=2):
            ws.cell(row=i, column=col, value=value).number_format = INT_FMT
    last = head + len(days)
    _style_body(ws, head + 1, last, 6)
    total_row = last + 1
    ws.cell(row=total_row, column=1, value="Total")
    for col, value in enumerate((totals.total, totals.desayuno, totals.comida, totals.cena, totals.visitors), start=2):
        ws.cell(row=total_row, column=col, value=value).number_format = INT_FMT
    for col in range(1, 7):
        c = ws.cell(row=total_row, column=col)
        c.font = Font(name=_FONT, size=10, bold=True, color=INK)
        c.border = Border(left=_THIN, right=_THIN, bottom=_THIN, top=Side(style="medium", color=PRIMARY))
    ws.cell(row=total_row, column=1).alignment = Alignment(horizontal="center")
    ws.freeze_panes = ws.cell(row=head + 1, column=1)
    _print_setup(ws, head, landscape=False)


def _by_employee_sheet(ws: Worksheet, meta: ReportMeta, rows: list[RecordRow], tz: ZoneInfo) -> None:
    ws.sheet_view.showGridLines = False
    row = _band(ws, meta, "Reporte por empleado", 8)
    labels = ["Número", "Nombre", "Departamento", "Fecha", "Hora", "Turno", "Folio", "Autorizado por"]
    _header(ws, row, labels, [12, 34, 22, 12, 11, 12, 16, 26])
    head = row
    for i, r in enumerate(rows, start=head + 1):
        local = r.created_at.astimezone(tz).replace(tzinfo=None)
        visitor = r.type == "VISITOR"
        number: object = "VISITANTE" if visitor else (int(r.employee_number) if r.employee_number else None)
        name = r.visitor_name if visitor else r.name
        values: list[object] = [
            number, name, None if visitor else r.department, local.date(), local.time(),
            SHIFT_LABEL.get(r.shift_code, r.shift_code), r.folio, r.authorized_by_name,
        ]
        for col, value in enumerate(values, start=1):
            ws.cell(row=i, column=col, value=value)
        ws.cell(row=i, column=4).number_format = DATE_FMT
        ws.cell(row=i, column=5).number_format = TIME_FMT
        ws.cell(row=i, column=7).number_format = "@"
    last = head + len(rows)
    _style_body(ws, head + 1, last, 8)
    for i, r in enumerate(rows, start=head + 1):
        num = ws.cell(row=i, column=1)
        num.alignment = Alignment(horizontal="right", indent=1)
        if r.type == "VISITOR":
            num.font = Font(name=_FONT, size=10, bold=True, color=VISITOR)
        for col in (4, 5, 6, 7):
            ws.cell(row=i, column=col).alignment = Alignment(horizontal="center")
    if rows:
        ws.auto_filter.ref = f"A{head}:H{last}"
    else:
        ws.cell(row=head + 1, column=1, value="Sin registros con estos filtros.").font = Font(
            name=_FONT, size=10, italic=True, color=INK_MUTE
        )
    ws.freeze_panes = ws.cell(row=head + 1, column=1)
    _print_setup(ws, head, landscape=True)


def build_workbook(
    meta: ReportMeta, days: list[DayTotals], totals: DayTotals, rows: list[RecordRow], tz: ZoneInfo
) -> bytes:
    """Arma el libro completo. Es CPU puro: el endpoint lo corre en un hilo aparte."""
    wb = Workbook()
    summary = wb.active
    assert summary is not None
    _summary_sheet(summary, meta, days, totals, len(rows))
    _by_date_sheet(wb.create_sheet("Por fecha"), meta, days, totals)
    _by_employee_sheet(wb.create_sheet("Por empleado"), meta, rows, tz)
    wb.properties.title = f"Reporte del comedor {_d(meta.date_from)} a {_d(meta.date_to)}"
    wb.properties.creator = meta.generated_by
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()

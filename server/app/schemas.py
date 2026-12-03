"""Modelos de entrada/salida del API (fuente de los tipos TS vía OpenAPI)."""

from datetime import date, datetime, time
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

Role = Literal["ADMIN", "VIEWER"]
ShiftCode = Literal["DESAYUNO", "COMIDA", "CENA"]
RecordType = Literal["EMPLOYEE", "VISITOR"]


class ORM(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class ErrorOut(BaseModel):
    detail: str
    field: str | None = None


# --- auth -------------------------------------------------------------------


class LoginIn(BaseModel):
    username: str = Field(min_length=1, max_length=50)
    password: str = Field(min_length=1, max_length=200)


class MeOut(ORM):
    id: int
    username: str
    full_name: str
    role: Role
    must_change_credentials: bool


class ChangeCredentialsIn(BaseModel):
    current_password: str = Field(min_length=1, max_length=200)
    new_password: str = Field(min_length=8, max_length=200)
    new_pin: str | None = Field(default=None, pattern=r"^[0-9]{4,6}$")


class OkOut(BaseModel):
    ok: bool = True


# --- turnos -----------------------------------------------------------------


class ShiftOut(BaseModel):
    code: ShiftCode
    label: str
    start_time: time
    end_time: time
    enabled: bool


# --- kiosko -----------------------------------------------------------------


class KioskStateOut(BaseModel):
    device_id: int
    device_name: str
    server_time: datetime
    time_zone: str
    company_title: str
    shifts: list[ShiftOut]
    active_shift: ShiftOut | None
    next_shift: ShiftOut | None
    visitor_locked_seconds: int


class HeartbeatIn(BaseModel):
    printer_status: Literal["UNKNOWN", "READY", "ERROR"]
    printer_detail: str | None = Field(default=None, max_length=300)
    app_version: str | None = Field(default=None, max_length=30)


class RegisterIn(BaseModel):
    employee_number: str = Field(pattern=r"^[0-9]{1,8}$")


class VisitorIn(BaseModel):
    # Se acepta cualquier cadena de dígitos: un PIN mal capturado cuenta como intento fallido.
    pin: str = Field(pattern=r"^[0-9]{1,12}$")
    visitor_name: str | None = Field(default=None, max_length=120)


class TicketOut(ORM):
    record_id: int
    folio: str
    type: RecordType
    employee_number: str | None
    name: str | None
    department: str | None
    visitor_name: str | None
    authorized_by_name: str | None
    shift_code: ShiftCode
    shift_label: str
    service_date: date
    created_at: datetime
    company_title: str
    footer: str
    reprint: bool = False


class RegistrationOut(ORM):
    outcome: Literal[
        "SUCCESS", "VISITOR_REQUIRED", "NOT_FOUND", "INACTIVE", "OUT_OF_HOURS", "DUPLICATE", "WRONG_PIN", "LOCKED"
    ]
    tone: Literal["success", "error", "warning", "info"]
    message: str
    detail: str | None
    ticket: TicketOut | None
    attempts_left: int | None
    locked_seconds: int | None


class PrintFailedIn(BaseModel):
    error: str = Field(min_length=1, max_length=300)


# --- dispositivos -----------------------------------------------------------


class DeviceIn(BaseModel):
    name: str = Field(min_length=1, max_length=80)


class DeviceOut(ORM):
    id: int
    name: str
    is_active: bool
    created_at: datetime
    revoked_at: datetime | None
    last_seen_at: datetime | None
    printer_status: Literal["UNKNOWN", "READY", "ERROR"]
    printer_detail: str | None
    app_version: str | None


class DeviceCreatedOut(BaseModel):
    device: DeviceOut
    token: str = Field(description="Se muestra una sola vez; en BD solo queda su hash.")


# --- registros y reportes ---------------------------------------------------


class RecordOut(ORM):
    id: int
    folio: str
    type: RecordType
    employee_number: str | None
    name: str | None
    department: str | None
    visitor_name: str | None
    authorized_by_name: str | None
    shift_code: ShiftCode
    service_date: date
    created_at: datetime
    printed: bool


class DayTotalsOut(ORM):
    service_date: date
    total: int
    desayuno: int
    comida: int
    cena: int
    visitors: int


class ByDateOut(BaseModel):
    rows: list[DayTotalsOut]
    totals: DayTotalsOut


class RecordPageOut(BaseModel):
    items: list[RecordOut]
    total: int


class DeviceStatusOut(ORM):
    id: int
    name: str
    online: bool = Field(description="Heartbeat recibido en los últimos 30 s.")
    last_seen_at: datetime | None
    printer_status: Literal["UNKNOWN", "READY", "ERROR"]
    printer_detail: str | None


class DashboardOut(BaseModel):
    service_date: date
    today: DayTotalsOut
    recent: list[RecordOut]
    devices: list[DeviceStatusOut]


# --- empleados ---------------------------------------------------------------

EmployeeStatus = Literal["ACTIVE", "INACTIVE"]


class EmployeeIn(BaseModel):
    employee_number: str = Field(min_length=1, max_length=8)
    full_name: str = Field(min_length=1, max_length=160)
    department: str = Field(min_length=1, max_length=100)


class EmployeeOut(ORM):
    id: int
    employee_number: str
    full_name: str
    department: str
    status: EmployeeStatus
    created_at: datetime
    updated_at: datetime


class EmployeePageOut(BaseModel):
    items: list[EmployeeOut]
    total: int


class NumberCheckOut(BaseModel):
    available: bool
    normalized: str | None
    message: str | None


ImportAction = Literal["NEW", "UPDATE", "UNCHANGED", "ERROR"]


class ImportRowIn(BaseModel):
    row: int = Field(ge=1)
    employee_number: str = Field(max_length=50)
    full_name: str = Field(max_length=300)
    department: str = Field(max_length=200)


class ImportRowOut(ORM):
    row: int
    employee_number: str
    full_name: str
    department: str
    action: ImportAction
    errors: list[str]


class ImportSummaryOut(ORM):
    new: int
    update: int
    unchanged: int
    error: int


class ImportPreviewOut(BaseModel):
    filename: str
    rows: list[ImportRowOut]
    summary: ImportSummaryOut


class ImportApplyIn(BaseModel):
    rows: list[ImportRowIn] = Field(min_length=1, max_length=5000)


class ImportResultOut(BaseModel):
    summary: ImportSummaryOut
    errors: list[ImportRowOut]


# --- reimpresión -------------------------------------------------------------

PrintJobStatus = Literal["PENDING", "SENT", "PRINTED", "ERROR"]


class ReprintIn(BaseModel):
    device_id: int | None = Field(default=None, description="Tablet destino; por defecto la del registro.")


class PrintJobOut(ORM):
    id: int
    record_id: int
    device_id: int
    status: PrintJobStatus
    error: str | None
    created_at: datetime
    updated_at: datetime


class PrintResultIn(BaseModel):
    ok: bool
    error: str | None = Field(default=None, max_length=300)

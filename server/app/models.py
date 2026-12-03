"""Modelos de la base de datos (PostgreSQL). La migración inicial está en alembic/versions."""

from datetime import date, datetime, time
from typing import Any

from sqlalchemy import (
    BigInteger,
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Identity,
    Index,
    Integer,
    SmallInteger,
    String,
    Time,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship

EMPLOYEE_NUMBER_RE = "^[1-9][0-9]{0,7}$"


class Base(DeclarativeBase):
    pass


def _pk() -> Mapped[int]:
    return mapped_column(BigInteger, Identity(always=True), primary_key=True)


def _created() -> Mapped[datetime]:
    return mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class Employee(Base):
    __tablename__ = "employees"
    __table_args__ = (
        CheckConstraint(f"employee_number ~ '{EMPLOYEE_NUMBER_RE}'", name="employee_number_format"),
        CheckConstraint("status IN ('ACTIVE','INACTIVE')", name="employee_status"),
        Index("ix_employees_department", "department"),
        Index("ix_employees_full_name", "full_name"),
    )

    id: Mapped[int] = _pk()
    employee_number: Mapped[str] = mapped_column(String(8), unique=True, nullable=False)
    full_name: Mapped[str] = mapped_column(String(160), nullable=False)
    department: Mapped[str] = mapped_column(String(100), nullable=False)
    status: Mapped[str] = mapped_column(String(10), nullable=False, server_default="ACTIVE")
    created_at: Mapped[datetime] = _created()
    updated_at: Mapped[datetime] = _created()


class Admin(Base):
    __tablename__ = "admins"
    __table_args__ = (
        CheckConstraint("role IN ('ADMIN','VIEWER')", name="admin_role"),
        # Un ADMIN autoriza visitantes con su PIN: debe tenerlo.
        CheckConstraint("role <> 'ADMIN' OR pin_hash IS NOT NULL", name="admin_requires_pin"),
        Index("uq_admins_username_lower", func.lower(text("username")), unique=True),
    )

    id: Mapped[int] = _pk()
    username: Mapped[str] = mapped_column(String(50), nullable=False)
    full_name: Mapped[str] = mapped_column(String(160), nullable=False)
    role: Mapped[str] = mapped_column(String(10), nullable=False, server_default="ADMIN")
    password_hash: Mapped[str] = mapped_column(String(100), nullable=False)
    pin_hash: Mapped[str | None] = mapped_column(String(100))
    must_change_credentials: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default="true")
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default="true")
    created_at: Mapped[datetime] = _created()
    last_login_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class AdminSession(Base):
    """Sesión web. El id es el SHA-256 del token de la cookie (el token no se guarda)."""

    __tablename__ = "sessions"
    __table_args__ = (Index("ix_sessions_admin", "admin_id"),)

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    admin_id: Mapped[int] = mapped_column(ForeignKey("admins.id", ondelete="CASCADE"), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    last_activity_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    ip: Mapped[str | None] = mapped_column(String(45))
    user_agent: Mapped[str | None] = mapped_column(String(300))
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    admin: Mapped[Admin] = relationship(lazy="joined")


class Device(Base):
    """Tablet del kiosko. Se autentica con un token Bearer (se guarda solo su SHA-256)."""

    __tablename__ = "devices"
    __table_args__ = (
        CheckConstraint("printer_status IN ('UNKNOWN','READY','ERROR')", name="device_printer_status"),
    )

    id: Mapped[int] = _pk()
    name: Mapped[str] = mapped_column(String(80), nullable=False)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default="true")
    created_by: Mapped[int | None] = mapped_column(ForeignKey("admins.id", ondelete="SET NULL"))
    created_at: Mapped[datetime] = _created()
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    last_seen_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    printer_status: Mapped[str] = mapped_column(String(10), nullable=False, server_default="UNKNOWN")
    printer_detail: Mapped[str | None] = mapped_column(String(300))
    app_version: Mapped[str | None] = mapped_column(String(30))
    # Bloqueo del flujo de visitante (por dispositivo, en BD para funcionar con varios workers).
    visitor_failures: Mapped[int] = mapped_column(SmallInteger, nullable=False, server_default="0")
    visitor_locked_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class Shift(Base):
    __tablename__ = "shifts"
    __table_args__ = (
        CheckConstraint("code IN ('DESAYUNO','COMIDA','CENA')", name="shift_code"),
        CheckConstraint("start_time < end_time", name="shift_range"),
    )

    code: Mapped[str] = mapped_column(String(10), primary_key=True)
    label: Mapped[str] = mapped_column(String(40), nullable=False)
    start_time: Mapped[time] = mapped_column(Time, nullable=False)
    end_time: Mapped[time] = mapped_column(Time, nullable=False)
    enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default="true")
    sort_order: Mapped[int] = mapped_column(SmallInteger, nullable=False, server_default="0")


class MealRecord(Base):
    __tablename__ = "meal_records"
    __table_args__ = (
        CheckConstraint("type IN ('EMPLOYEE','VISITOR')", name="meal_type"),
        CheckConstraint(
            "(type = 'EMPLOYEE' AND employee_id IS NOT NULL AND authorized_by IS NULL)"
            " OR (type = 'VISITOR' AND authorized_by IS NOT NULL AND employee_id IS NULL)",
            name="meal_type_fields",
        ),
        # Un empleado: un registro por turno y fecha. La garantía real está aquí, no solo en código.
        Index(
            "uq_meal_employee_shift_day",
            "employee_id",
            "shift_code",
            "service_date",
            unique=True,
            postgresql_where=text("type = 'EMPLOYEE'"),
        ),
        Index("ix_meal_service_date", "service_date"),
        Index("ix_meal_created_at", "created_at"),
        Index("ix_meal_employee_number", "employee_number_snapshot"),
    )

    id: Mapped[int] = _pk()
    folio: Mapped[str] = mapped_column(String(12), unique=True, nullable=False)
    type: Mapped[str] = mapped_column(String(10), nullable=False)
    employee_id: Mapped[int | None] = mapped_column(ForeignKey("employees.id", ondelete="RESTRICT"))
    # Snapshots: los reportes históricos no cambian si se edita el empleado.
    employee_number_snapshot: Mapped[str | None] = mapped_column(String(8))
    name_snapshot: Mapped[str | None] = mapped_column(String(160))
    department_snapshot: Mapped[str | None] = mapped_column(String(100))
    visitor_name: Mapped[str | None] = mapped_column(String(120))
    authorized_by: Mapped[int | None] = mapped_column(ForeignKey("admins.id", ondelete="RESTRICT"))
    device_id: Mapped[int | None] = mapped_column(ForeignKey("devices.id", ondelete="SET NULL"))
    shift_code: Mapped[str] = mapped_column(ForeignKey("shifts.code"), nullable=False)
    service_date: Mapped[date] = mapped_column(Date, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    printed: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default="false")
    printed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    print_error: Mapped[str | None] = mapped_column(String(300))


class FolioCounter(Base):
    __tablename__ = "folio_counters"

    service_date: Mapped[date] = mapped_column(Date, primary_key=True)
    last_seq: Mapped[int] = mapped_column(Integer, nullable=False)


class PrintJob(Base):
    """Reimpresión pedida desde la web; se empuja a la tablet por SSE."""

    __tablename__ = "print_jobs"
    __table_args__ = (
        CheckConstraint("status IN ('PENDING','SENT','PRINTED','ERROR')", name="print_job_status"),
        Index("ix_print_jobs_device_status", "device_id", "status"),
    )

    id: Mapped[int] = _pk()
    record_id: Mapped[int] = mapped_column(ForeignKey("meal_records.id", ondelete="CASCADE"), nullable=False)
    device_id: Mapped[int] = mapped_column(ForeignKey("devices.id", ondelete="CASCADE"), nullable=False)
    requested_by: Mapped[int | None] = mapped_column(ForeignKey("admins.id", ondelete="SET NULL"))
    status: Mapped[str] = mapped_column(String(10), nullable=False, server_default="PENDING")
    error: Mapped[str | None] = mapped_column(String(300))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)


class Setting(Base):
    __tablename__ = "settings"

    key: Mapped[str] = mapped_column(String(50), primary_key=True)
    value: Mapped[Any] = mapped_column(JSONB, nullable=False)


class AuditLog(Base):
    __tablename__ = "audit_log"
    __table_args__ = (Index("ix_audit_created_at", "created_at"),)

    id: Mapped[int] = _pk()
    admin_id: Mapped[int | None] = mapped_column(ForeignKey("admins.id", ondelete="SET NULL"))
    device_id: Mapped[int | None] = mapped_column(ForeignKey("devices.id", ondelete="SET NULL"))
    action: Mapped[str] = mapped_column(String(50), nullable=False)
    entity: Mapped[str] = mapped_column(String(30), nullable=False)
    entity_id: Mapped[str | None] = mapped_column(String(40))
    details: Mapped[Any | None] = mapped_column(JSONB)
    ip: Mapped[str | None] = mapped_column(String(45))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)


class LoginAttempt(Base):
    """Rate limit del login en BD (vale con varios workers de uvicorn)."""

    __tablename__ = "login_attempts"
    __table_args__ = (Index("ix_login_attempts_ip_time", "ip", "created_at"),)

    id: Mapped[int] = _pk()
    ip: Mapped[str] = mapped_column(String(45), nullable=False)
    username: Mapped[str | None] = mapped_column(String(50))
    success: Mapped[bool] = mapped_column(Boolean, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)


__all__ = [
    "Admin", "AdminSession", "AuditLog", "Base", "Device", "Employee", "FolioCounter",
    "LoginAttempt", "MealRecord", "PrintJob", "Setting", "Shift",
]

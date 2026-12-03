"""Errores de negocio que los endpoints traducen a HTTP."""


class BusinessError(Exception):
    """Regla de negocio violada (→ 409/422 según el caso)."""

    status_code = 409

    def __init__(self, message: str, *, field: str | None = None) -> None:
        super().__init__(message)
        self.message = message
        self.field = field


class NotFoundError(BusinessError):
    status_code = 404


class ValidationFailed(BusinessError):
    status_code = 422

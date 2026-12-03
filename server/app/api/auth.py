from fastapi import APIRouter, HTTPException, Request, Response, status

from app.deps import DB, AnyUser, ClockDep, client_ip
from app.schemas import ChangeCredentialsIn, LoginIn, MeOut, OkOut
from app.services import admins as admin_service
from app.services import auth as auth_service
from app.services.audit import audit
from app.services.passwords import verify_secret

router = APIRouter(prefix="/api/auth", tags=["auth"])


def _set_cookie(request: Request, response: Response, token: str) -> None:
    cfg = request.app.state.settings
    response.set_cookie(
        auth_service.COOKIE_NAME, token, httponly=True, samesite="strict",
        secure=cfg.cookie_secure, path="/",
    )


@router.post("/login", response_model=MeOut, responses={401: {}, 429: {}})
async def login(body: LoginIn, request: Request, response: Response, db: DB, clock: ClockDep) -> MeOut:
    ip = client_ip(request)
    if await auth_service.is_rate_limited(db, clock, ip):
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "Demasiados intentos. Espere un minuto.")
    admin = await auth_service.check_credentials(db, body.username, body.password)
    await auth_service.record_attempt(db, clock, ip, body.username, admin is not None)
    if admin is None:
        await db.commit()
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Usuario o contraseña incorrectos.")
    token = await auth_service.create_session(db, clock, admin, ip, request.headers.get("user-agent"))
    audit(db, clock, action="login", entity="admin", entity_id=admin.id, admin_id=admin.id, ip=ip)
    await db.commit()
    _set_cookie(request, response, token)
    return MeOut.model_validate(admin)


@router.post("/logout", response_model=OkOut)
async def logout(request: Request, response: Response, db: DB, clock: ClockDep) -> OkOut:
    token = request.cookies.get(auth_service.COOKIE_NAME)
    if token:
        await auth_service.revoke_session(db, clock, token)
        await db.commit()
    response.delete_cookie(auth_service.COOKIE_NAME, path="/")
    return OkOut()


@router.get("/me", response_model=MeOut)
async def me(ctx: AnyUser) -> MeOut:
    return MeOut.model_validate(ctx.admin)


@router.post("/change-credentials", response_model=MeOut, responses={401: {}, 422: {}})
async def change_credentials(body: ChangeCredentialsIn, ctx: AnyUser, request: Request, db: DB, clock: ClockDep) -> MeOut:
    admin = ctx.admin
    if not await verify_secret(body.current_password, admin.password_hash):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "La contraseña actual no es correcta.")
    if body.new_password == body.current_password:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "La nueva contraseña debe ser distinta.")
    await admin_service.set_password(admin, body.new_password)
    if admin.role == "ADMIN":
        if body.new_pin is None:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Capture un nuevo PIN.")
        await admin_service.set_pin(db, admin, body.new_pin)
    admin.must_change_credentials = False
    audit(db, clock, action="change_credentials", entity="admin", entity_id=admin.id,
          admin_id=admin.id, ip=client_ip(request))
    await db.commit()
    return MeOut.model_validate(admin)

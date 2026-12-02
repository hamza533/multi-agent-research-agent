from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy.orm import Session

from app import auth
from app.config import get_settings
from app.db import get_db
from app.models import AuthSession
from app.schemas import AuthConfigOut, DemoCredentials, LoginIn, SessionOut, UserOut

router = APIRouter(prefix="/auth", tags=["auth"])

# Public demo only: a reviewer account whose password is shown on the login page.
# `make seed` creates it when DEMO_MODE=true. It holds the analyst and reviewer roles (not admin);
# the two checkpoints are still separate steps.
DEMO_EMAIL = "demo@scout-research.dev"
DEMO_PASSWORD = "scout-demo-2026"  # noqa: S105  (public by design, demo mode only)


@router.get("/config", response_model=AuthConfigOut)
def auth_config() -> AuthConfigOut:
    demo = get_settings().demo_mode
    return AuthConfigOut(
        demo_mode=demo,
        demo_credentials=DemoCredentials(email=DEMO_EMAIL, password=DEMO_PASSWORD)
        if demo
        else None,
    )


@router.post("/login", response_model=SessionOut)
def login(
    body: LoginIn, request: Request, response: Response, db: Session = Depends(get_db)
) -> SessionOut:
    ip = auth.client_ip(request)
    auth.check_login_rate(db, ip, body.email)
    user = auth.authenticate(db, body.email, body.password)
    if user is None:
        auth.record_failed_login(db, ip, body.email)
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Wrong email or password.")
    csrf = auth.start_session(db, user, response)
    return SessionOut(user=UserOut.model_validate(user), csrf_token=csrf)


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout(
    request: Request,
    response: Response,
    _: AuthSession = Depends(auth.current_session),
    db: Session = Depends(get_db),
) -> Response:
    auth.end_session(db, request, response)
    response.status_code = status.HTTP_204_NO_CONTENT
    return response


@router.get("/me", response_model=SessionOut)
def me(session: AuthSession = Depends(auth.current_session)) -> SessionOut:
    return SessionOut(user=UserOut.model_validate(session.user), csrf_token=session.csrf_token)

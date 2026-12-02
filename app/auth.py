"""Users, Argon2 password hashes, database-backed sessions in httpOnly cookies, CSRF and roles.

- Session cookie holds a random token; the database stores only its HMAC (keyed by SESSION_SECRET).
- CSRF: double-submit. The `csrf_token` cookie is readable by the UI, which echoes it in the
  `X-CSRF-Token` header on every state-changing request; it must match the session's token.
- Login is rate limited per IP + email (5 failures per 15 minutes).
"""

import hashlib
import hmac
import secrets
from collections.abc import Callable
from datetime import UTC, datetime, timedelta

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError
from fastapi import Depends, HTTPException, Request, Response, status
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.db import get_db
from app.models import AuthSession, LoginAttempt, User

SESSION_COOKIE = "session"
CSRF_COOKIE = "csrf_token"
CSRF_HEADER = "X-CSRF-Token"
SAFE_METHODS = {"GET", "HEAD", "OPTIONS"}
MAX_FAILED_LOGINS = 5
LOGIN_WINDOW = timedelta(minutes=15)
ROLES = ("admin", "analyst", "reviewer")

_hasher = PasswordHasher()


def hash_password(password: str) -> str:
    return _hasher.hash(password)


def verify_password(password_hash: str, password: str) -> bool:
    try:
        return _hasher.verify(password_hash, password)
    except (VerificationError, InvalidHashError):
        return False


def _token_hash(token: str) -> str:
    key = get_settings().session_secret.encode()
    return hmac.new(key, token.encode(), hashlib.sha256).hexdigest()


def create_user(
    session: Session, email: str, password: str, roles: list[str], name: str = ""
) -> User:
    if not roles or any(r not in ROLES for r in roles):
        raise ValueError(f"roles must be a non-empty subset of {ROLES}")
    if len(password) < 12:
        raise ValueError("password must be at least 12 characters")
    user = User(
        email=email.strip().lower(),
        name=name.strip() or email.split("@")[0].title(),
        password_hash=hash_password(password),
        roles=sorted(set(roles)),
    )
    session.add(user)
    session.commit()
    return user


def client_ip(request: Request) -> str:
    # Render and Container Apps sit behind a proxy that sets X-Forwarded-For.
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


def _attempt_key(ip: str, email: str) -> str:
    return hashlib.sha256(f"{ip}|{email.lower()}".encode()).hexdigest()


def check_login_rate(session: Session, ip: str, email: str) -> None:
    since = datetime.now(UTC) - LOGIN_WINDOW
    failures = (
        session.scalar(
            select(func.count(LoginAttempt.id)).where(
                LoginAttempt.key == _attempt_key(ip, email), LoginAttempt.created_at >= since
            )
        )
        or 0
    )
    if failures >= MAX_FAILED_LOGINS:
        raise HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS,
            "Too many attempts. For your security, please wait 15 minutes and try again.",
        )


def record_failed_login(session: Session, ip: str, email: str) -> None:
    session.add(LoginAttempt(key=_attempt_key(ip, email)))
    session.commit()


def authenticate(session: Session, email: str, password: str) -> User | None:
    user = session.scalar(select(User).where(User.email == email.strip().lower()))
    if user is None or not user.is_active:
        _hasher.hash(password)  # keep timing similar for unknown users
        return None
    return user if verify_password(user.password_hash, password) else None


def start_session(session: Session, user: User, response: Response) -> str:
    settings = get_settings()
    token = secrets.token_urlsafe(32)
    csrf = secrets.token_urlsafe(32)
    expires = datetime.now(UTC) + timedelta(hours=settings.session_hours)
    session.add(
        AuthSession(
            token_hash=_token_hash(token), csrf_token=csrf, user_id=user.id, expires_at=expires
        )
    )
    session.commit()
    max_age = settings.session_hours * 3600
    response.set_cookie(
        SESSION_COOKIE,
        token,
        max_age=max_age,
        httponly=True,
        secure=settings.cookie_secure,
        samesite="lax",
        path="/",
    )
    response.set_cookie(
        CSRF_COOKIE,
        csrf,
        max_age=max_age,
        httponly=False,
        secure=settings.cookie_secure,
        samesite="lax",
        path="/",
    )
    return csrf


def end_session(session: Session, request: Request, response: Response) -> None:
    token = request.cookies.get(SESSION_COOKIE)
    if token:
        session.execute(delete(AuthSession).where(AuthSession.token_hash == _token_hash(token)))
        session.commit()
    response.delete_cookie(SESSION_COOKIE, path="/")
    response.delete_cookie(CSRF_COOKIE, path="/")


def current_session(request: Request, db: Session = Depends(get_db)) -> AuthSession:
    token = request.cookies.get(SESSION_COOKIE)
    if not token:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Please sign in to continue.")
    auth = db.scalar(select(AuthSession).where(AuthSession.token_hash == _token_hash(token)))
    if auth is None or auth.expires_at < datetime.now(UTC) or not auth.user.is_active:
        raise HTTPException(
            status.HTTP_401_UNAUTHORIZED, "Your session has ended. Please sign in again."
        )
    if request.method not in SAFE_METHODS:
        sent = request.headers.get(CSRF_HEADER, "")
        if not sent or not hmac.compare_digest(sent, auth.csrf_token):
            raise HTTPException(
                status.HTTP_403_FORBIDDEN,
                "This page has been open a long time. Please reload it and try again.",
            )
    return auth


def current_user(auth: AuthSession = Depends(current_session)) -> User:
    return auth.user


def require_roles(*roles: str) -> Callable[[User], User]:
    """Dependency factory: the user must hold one of `roles` (admins hold every role)."""
    label = " or ".join(roles)

    def _check(user: User = Depends(current_user)) -> User:
        if not user.has_role(*roles):
            raise HTTPException(status.HTTP_403_FORBIDDEN, f"This needs the {label} role.")
        return user

    return _check


require_admin = require_roles("admin")
require_analyst = require_roles("analyst")
require_reviewer = require_roles("reviewer")

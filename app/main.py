import logging
import time
import uuid
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text

from app import worker
from app.api import admin, auth, reports, runs
from app.config import INSECURE_SECRET, get_settings
from app.db import get_engine
from app.logging_setup import configure_logging, request_id_var

log = logging.getLogger("app.http")


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    settings = get_settings()
    configure_logging()
    if settings.cookie_secure and settings.session_secret in ("", INSECURE_SECRET):
        raise RuntimeError("Set SESSION_SECRET to a long random string (see .env.example).")
    if settings.sentry_dsn:
        import sentry_sdk

        sentry_sdk.init(dsn=settings.sentry_dsn, traces_sample_rate=0.0)  # PII off by default
    if settings.worker_mode == "embedded":
        worker.start_embedded()
    log.info(
        "api started",
        extra={"worker_mode": settings.worker_mode, "demo_mode": settings.demo_mode},
    )
    yield
    if settings.worker_mode == "embedded":
        worker.stop_embedded()


app = FastAPI(
    title="Scout Research API",
    version="0.1.0",
    description="Multi-agent research reports: planner, parallel researchers, writer and reviewer, "
    "with two human checkpoints. Sign in with `POST /auth/login`; state-changing requests need "
    "the `X-CSRF-Token` header.",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=get_settings().origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
    allow_headers=["Content-Type", "X-CSRF-Token", "X-Request-ID", "Last-Event-ID"],
)

UNLOGGED = ("/health",)


@app.middleware("http")
async def request_context(
    request: Request, call_next: Callable[[Request], Awaitable[Response]]
) -> Response:
    request_id = request.headers.get("x-request-id", "")[:64] or uuid.uuid4().hex
    token = request_id_var.set(request_id)
    started = time.monotonic()
    try:
        response = await call_next(request)
    except Exception:
        log.exception("unhandled error", extra={"path": request.url.path})
        response = JSONResponse({"detail": "Internal server error."}, status_code=500)
    finally:
        request_id_var.reset(token)
    elapsed = int((time.monotonic() - started) * 1000)
    response.headers["X-Request-ID"] = request_id
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["Content-Security-Policy"] = "default-src 'none'; frame-ancestors 'none'"
    response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
    if request.url.scheme == "https" or request.headers.get("x-forwarded-proto") == "https":
        response.headers["Strict-Transport-Security"] = "max-age=63072000; includeSubDomains"
    if request.url.path not in UNLOGGED:
        log.info(
            "request",
            extra={
                "request_id": request_id,
                "method": request.method,
                "path": request.url.path,
                "status": response.status_code,
                "ms": elapsed,
            },
        )
    return response


@app.get("/health", tags=["health"])
def health() -> dict[str, str]:
    """Liveness: the process is up. No dependencies are checked."""
    return {"status": "ok"}


@app.get("/ready", tags=["health"])
def ready() -> JSONResponse:
    """Readiness: the database is reachable and migrated (checkpoint tables included)."""
    checks: dict[str, str] = {}
    try:
        with get_engine().connect() as connection:
            connection.execute(text("SELECT 1 FROM runs LIMIT 1"))
            connection.execute(text("SELECT 1 FROM checkpoints LIMIT 1"))
        checks["database"] = "ok"
    except Exception:
        checks["database"] = "unavailable"
    ok = all(v == "ok" for v in checks.values())
    return JSONResponse(
        {"status": "ok" if ok else "unavailable", "checks": checks}, status_code=200 if ok else 503
    )


app.include_router(auth.router)
app.include_router(runs.router)
app.include_router(reports.router)
app.include_router(admin.router)

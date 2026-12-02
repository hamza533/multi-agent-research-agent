"""Test setup: a real Postgres (TEST_DATABASE_URL), migrated with Alembic, emptied before each test.

LLM and Tavily run in mock mode (app/mocks.py), so tests never spend real credits.
"""

import os
from collections.abc import Callable, Iterator
from pathlib import Path

TEST_DB = os.environ.get(
    "TEST_DATABASE_URL", "postgresql+psycopg://research:research@localhost:55462/research_test"
)
os.environ.update(
    {
        "DATABASE_URL": TEST_DB,
        "LLM_PROVIDER": "mock",
        "SEARCH_PROVIDER": "mock",
        "GEMINI_API_KEY": "",
        "TAVILY_API_KEY": "",
        "LANGFUSE_PUBLIC_KEY": "",
        "LANGFUSE_SECRET_KEY": "",
        "SMTP_HOST": "",
        "WORKER_MODE": "separate",
        "COOKIE_SECURE": "false",
        "SESSION_SECRET": "test-secret",
        "DEMO_MODE": "false",
        "EVAL_AUTO_APPROVE": "false",
        "JOB_POLL_SECONDS": "0.05",
        "LLM_MAX_RPM": "10000",
        "MOCK_SEARCH_DELAY_SECONDS": "0",
    }
)

import pytest  # noqa: E402
from alembic import command  # noqa: E402
from alembic.config import Config  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import create_engine, text  # noqa: E402
from sqlalchemy.engine import make_url  # noqa: E402
from sqlalchemy.orm import Session  # noqa: E402

from app.config import get_settings  # noqa: E402
from app.db import Base, get_sessionmaker  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
PASSWORD = "correct-horse-battery"
CHECKPOINT_TABLES = "checkpoints, checkpoint_blobs, checkpoint_writes"


def _ensure_database() -> None:
    url = make_url(TEST_DB)
    admin = create_engine(url.set(database="postgres"), isolation_level="AUTOCOMMIT")
    with admin.connect() as connection:
        exists = connection.scalar(
            text("SELECT 1 FROM pg_database WHERE datname = :n"), {"n": url.database}
        )
        if not exists:
            connection.execute(text(f'CREATE DATABASE "{url.database}"'))
    admin.dispose()


@pytest.fixture(scope="session", autouse=True)
def _migrated() -> None:
    _ensure_database()
    config = Config(str(ROOT / "alembic.ini"))
    config.set_main_option("script_location", str(ROOT / "migrations"))
    config.attributes["database_url"] = TEST_DB
    command.upgrade(config, "head")


def truncate_all() -> None:
    with get_sessionmaker()() as session:
        tables = ", ".join(t.name for t in Base.metadata.sorted_tables)
        session.execute(text(f"TRUNCATE {tables}, {CHECKPOINT_TABLES} RESTART IDENTITY CASCADE"))
        session.commit()


@pytest.fixture(autouse=True)
def _clean_db(_migrated: None) -> Iterator[None]:
    get_settings.cache_clear()
    truncate_all()
    yield
    get_settings.cache_clear()


@pytest.fixture
def db() -> Iterator[Session]:
    with get_sessionmaker()() as session:
        yield session


@pytest.fixture
def set_env(monkeypatch: pytest.MonkeyPatch) -> Callable[[str, str], None]:
    """Change a setting for one test: set_env("DEMO_MODE", "true")."""

    def _set(key: str, value: str) -> None:
        monkeypatch.setenv(key, value)
        get_settings.cache_clear()

    return _set


@pytest.fixture
def client() -> Iterator[TestClient]:
    from app.main import app

    with TestClient(app) as test_client:
        yield test_client


def make_user(db: Session, email: str, roles: list[str]) -> None:
    from app.auth import create_user

    create_user(db, email, PASSWORD, roles)


def login(client: TestClient, db: Session, *roles: str) -> dict[str, str]:
    email = f"{'-'.join(roles)}@example.com"
    make_user(db, email, list(roles))
    response = client.post("/auth/login", json={"email": email, "password": PASSWORD})
    assert response.status_code == 200, response.text
    return {"X-CSRF-Token": response.json()["csrf_token"]}


@pytest.fixture
def analyst(client: TestClient, db: Session) -> dict[str, str]:
    return login(client, db, "analyst")


@pytest.fixture
def everyone(client: TestClient, db: Session) -> dict[str, str]:
    """One user with the analyst and reviewer roles (like the demo user)."""
    return login(client, db, "analyst", "reviewer")


def run_jobs(limit: int = 50) -> int:
    from app.worker import Worker

    worker = Worker("test-worker")
    done = 0
    while done < limit and worker.run_once():
        done += 1
    return done

"""LangGraph checkpoint tables (PostgresSaver).

Revision ID: 0002
Revises: 0001
Create Date: 2026-12-02

The tables belong to `langgraph-checkpoint-postgres`; its own `setup()` creates and upgrades them.
Running it from a migration means the app never creates tables at runtime (CONVENTIONS 10) and a
new deploy that bumps the checkpointer package also migrates its tables. `setup()` uses
CREATE INDEX CONCURRENTLY, so it needs its own autocommit connection.
"""

from collections.abc import Sequence

import psycopg
from alembic import op
from langgraph.checkpoint.postgres import PostgresSaver

revision: str = "0002"
down_revision: str | None = "0001"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _url() -> str:
    url = op.get_bind().engine.url.render_as_string(hide_password=False)
    return url.replace("postgresql+psycopg://", "postgresql://", 1)


def upgrade() -> None:
    with psycopg.connect(_url(), autocommit=True) as conn:
        PostgresSaver(conn).setup()  # type: ignore[arg-type]


def downgrade() -> None:
    for table in ("checkpoint_writes", "checkpoint_blobs", "checkpoints", "checkpoint_migrations"):
        op.execute(f"DROP TABLE IF EXISTS {table}")

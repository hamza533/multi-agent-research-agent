"""Environment-driven configuration. Every variable is documented in .env.example."""

from decimal import Decimal
from functools import lru_cache
from typing import Literal

from pydantic import Field, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

INSECURE_SECRET = "change-me-in-env"  # noqa: S105  (placeholder; refused when COOKIE_SECURE=true)


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    # LLM (Gemini free tier in development; see app/llm.py)
    gemini_api_key: str = ""
    llm_model: str = "gemini-3.6-flash"
    llm_max_rpm: int = Field(default=8, ge=1)
    llm_provider: Literal["gemini", "mock"] = "gemini"
    llm_timeout_seconds: float = 90.0

    # Web research
    tavily_api_key: str = ""
    search_provider: Literal["tavily", "mock"] = "tavily"
    mock_search_delay_seconds: float = 0.0  # tests only: makes mocked research take time
    mock_llm_delay_seconds: float = 0.0  # e2e only: makes mocked LLM answers take time

    # Tracing (Langfuse Cloud; off unless both keys are set)
    langfuse_public_key: str = ""
    langfuse_secret_key: str = ""
    langfuse_host: str = "https://cloud.langfuse.com"

    # Database
    database_url: str = "postgresql+psycopg://research:research@localhost:55462/research"

    # Research limits
    research_concurrency: int = Field(default=2, ge=1, le=8)
    max_sources_per_question: int = Field(default=6, ge=1, le=20)
    max_revision_loops: int = Field(default=2, ge=0, le=5)
    min_distinct_domains: int = Field(default=4, ge=1)
    max_run_cost_usd: Decimal = Decimal("1.00")
    max_run_minutes: int = Field(default=20, ge=1)
    max_run_sources: int = Field(default=40, ge=1)
    max_run_llm_calls: int = Field(default=60, ge=1)
    max_run_tokens: int = Field(default=600_000, ge=1000)

    # Paid-tier list prices used for cost estimates and budgets (USD)
    # gemini-3.6-flash, Gemini API pricing page (2026-11)
    llm_price_per_mtok_in: Decimal = Decimal("1.50")
    llm_price_per_mtok_out: Decimal = Decimal("7.50")
    # Tavily pay-as-you-go: basic search = 1 credit, basic extract = 1 credit per 5 URLs
    tavily_price_per_credit: Decimal = Decimal("0.008")

    # Email delivery (optional)
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_password: str = ""
    smtp_starttls: bool = True
    email_from: str = "Scout Research <reports@example.com>"

    # Demo mode
    demo_mode: bool = False
    demo_daily_runs: int = Field(default=3, ge=0)
    demo_email_allowlist: str = ""
    demo_daily_cost_usd: Decimal = Decimal("1.00")
    demo_runs_per_ip_hour: int = Field(default=2, ge=1)
    eval_auto_approve: bool = False

    # Retention
    run_retention_days: int = Field(default=90, ge=1)

    # Web
    allowed_origins: str = "http://localhost:3030"
    session_secret: str = INSECURE_SECRET
    cookie_secure: bool = True
    session_hours: int = 12
    public_ui_url: str = "http://localhost:3030"

    # Jobs
    worker_mode: Literal["embedded", "separate"] = "embedded"
    job_poll_seconds: float = 1.0
    job_lease_seconds: int = 120
    job_heartbeat_seconds: int = 20
    job_max_attempts: int = 5

    # Observability
    sentry_dsn: str = ""
    log_level: str = "INFO"

    @field_validator("database_url")
    @classmethod
    def _psycopg_driver(cls, v: str) -> str:
        # Neon and Render hand out postgres:// URLs; SQLAlchemy needs the driver name.
        for prefix in ("postgres://", "postgresql://"):
            if v.startswith(prefix):
                return "postgresql+psycopg://" + v[len(prefix) :]
        return v

    @model_validator(mode="after")
    def _eval_only_in_demo(self) -> "Settings":
        if self.eval_auto_approve and not self.demo_mode:
            raise ValueError("EVAL_AUTO_APPROVE=true is only allowed together with DEMO_MODE=true")
        return self

    @property
    def origins(self) -> list[str]:
        return [o.strip() for o in self.allowed_origins.split(",") if o.strip()]

    @property
    def email_allowlist(self) -> set[str]:
        return {e.strip().lower() for e in self.demo_email_allowlist.split(",") if e.strip()}

    @property
    def psycopg_url(self) -> str:
        """The same database URL in the form psycopg (and so PostgresSaver) expects."""
        return self.database_url.replace("postgresql+psycopg://", "postgresql://", 1)

    @property
    def tracing_enabled(self) -> bool:
        return bool(self.langfuse_public_key and self.langfuse_secret_key)


@lru_cache
def get_settings() -> Settings:
    return Settings()

"""Request and response models (the API contract in docs/api.md)."""

import re
import uuid
from datetime import datetime
from decimal import Decimal
from typing import Annotated, Any, Literal

from pydantic import AfterValidator, BaseModel, ConfigDict, Field, field_validator

Role = Literal["admin", "analyst", "reviewer"]
ReportType = Literal["overview", "comparison", "market_scan"]
Depth = Literal["quick", "standard", "deep"]

_DOMAIN_CHARS = set("abcdefghijklmnopqrstuvwxyz0123456789.-")
_EMAIL = re.compile(r"^[^@\s<>,;]{1,64}@[^@\s<>,;]+\.[a-z]{2,}$", re.IGNORECASE)


def _email(value: str) -> str:
    value = value.strip().lower()
    if len(value) > 320 or not _EMAIL.match(value):
        raise ValueError(f"{value!r} is not an email address")
    return value


# A plain check is enough here (no email-validator dependency): delivery goes to addresses an
# admin or the demo allow-list approved, and SMTP rejects anything malformed.
Email = Annotated[str, AfterValidator(_email)]


# ---- Auth and users -----------------------------------------------------------------------------


class LoginIn(BaseModel):
    email: str = Field(min_length=3, max_length=320)
    password: str = Field(min_length=1, max_length=200)


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    email: str
    name: str
    roles: list[str]


class SessionOut(BaseModel):
    user: UserOut
    csrf_token: str


class DemoCredentials(BaseModel):
    email: str
    password: str


class AuthConfigOut(BaseModel):
    demo_mode: bool
    demo_credentials: DemoCredentials | None = None


class UserCreate(BaseModel):
    email: Email
    name: str = Field(default="", max_length=120)
    password: str = Field(min_length=12, max_length=200)
    roles: list[Role] = Field(min_length=1)


# ---- Runs ---------------------------------------------------------------------------------------


class SourceRules(BaseModel):
    allowed_domains: list[str] = Field(default_factory=list, max_length=30)
    blocked_domains: list[str] = Field(default_factory=list, max_length=30)
    recency_months: int | None = Field(default=None, ge=1, le=120)
    language: str | None = Field(default=None, max_length=30)
    region: str | None = Field(default=None, max_length=60)

    @field_validator("allowed_domains", "blocked_domains")
    @classmethod
    def _domains(cls, values: list[str]) -> list[str]:
        cleaned = []
        for value in values:
            domain = value.strip().lower().removeprefix("https://").removeprefix("http://")
            domain = domain.removeprefix("www.").split("/")[0]
            if not domain:
                continue
            if "." not in domain or not set(domain) <= _DOMAIN_CHARS or len(domain) > 253:
                raise ValueError(f"{value!r} is not a domain name")
            cleaned.append(domain)
        return sorted(set(cleaned))


class RunCreate(BaseModel):
    topic: str = Field(min_length=5, max_length=500)
    focus: str = Field(default="", max_length=500)
    report_type: ReportType = "overview"
    depth: Depth = "standard"
    rules: SourceRules = Field(default_factory=SourceRules)

    @field_validator("topic", "focus")
    @classmethod
    def _strip(cls, value: str) -> str:
        return " ".join(value.split())


class SubQuestionIn(BaseModel):
    id: str | None = Field(default=None, max_length=20)
    question: str = Field(min_length=5, max_length=300)
    intents: list[str] = Field(default_factory=list, max_length=5)

    @field_validator("intents")
    @classmethod
    def _intents(cls, values: list[str]) -> list[str]:
        return [" ".join(v.split())[:150] for v in values if v.strip()]


class PlanEdit(BaseModel):
    sub_questions: list[SubQuestionIn] = Field(min_length=1, max_length=8)
    outline: list[str] = Field(min_length=1, max_length=12)

    @field_validator("outline")
    @classmethod
    def _outline(cls, values: list[str]) -> list[str]:
        cleaned = [" ".join(v.split())[:150] for v in values if v.strip()]
        if not cleaned:
            raise ValueError("the outline needs at least one heading")
        return cleaned


class PlanDecision(BaseModel):
    action: Literal["approve", "cancel"]
    edits: PlanEdit | None = None


class ReportDecision(BaseModel):
    action: Literal["approve", "request_changes", "reject"]
    comment: str = Field(default="", max_length=4000)
    override_reason: str = Field(default="", max_length=2000)


class PlanOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    version: int
    sub_questions: list[dict[str, Any]]
    outline: list[str]
    estimate: dict[str, Any]
    created_by: str
    approved_at: datetime | None
    created_at: datetime


class UsageByAgent(BaseModel):
    agent: str
    calls: int
    tokens: int
    cost_usd: Decimal
    ms: int


class RunSummary(BaseModel):
    id: uuid.UUID
    topic: str
    status: str
    report_type: str
    depth: str
    created_at: datetime
    finished_at: datetime | None
    created_by: str | None
    est_cost_usd: Decimal
    sources: int = 0
    notes: int = 0
    is_example: bool = False


class RunDetail(RunSummary):
    options: dict[str, Any]
    budgets: dict[str, Any]
    tokens_in: int
    tokens_out: int
    llm_calls: int
    search_calls: int
    extract_calls: int
    active_seconds: float
    partial_reason: str | None
    error: str | None
    trace_url: str | None
    graph_version: str
    plan: PlanOut | None
    latest_report_version: int | None
    usage_by_agent: list[UsageByAgent] = Field(default_factory=list)
    can_approve_plan: bool = False
    can_review_report: bool = False


class RunList(BaseModel):
    items: list[RunSummary]
    total: int


class EventOut(BaseModel):
    seq: int
    type: str
    payload: dict[str, Any]
    ts: datetime


# ---- Reports ------------------------------------------------------------------------------------


class ReportOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    run_id: uuid.UUID
    version: int
    title: str
    markdown: str
    claims: list[dict[str, Any]]
    sources: list[dict[str, Any]]
    review: dict[str, Any] | None
    is_partial: bool
    partial_reason: str | None
    status: str
    trigger: str
    human_comment: str | None
    override_reason: str | None
    approved_by_name: str | None = None
    approved_at: datetime | None
    created_at: datetime


class ReportVersionOut(BaseModel):
    version: int
    status: str
    trigger: str
    created_at: datetime
    supported: int
    partial: int
    unsupported: int


class SourceOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    sub_question_id: str
    url: str
    title: str
    domain: str
    published_at: datetime | None
    quality_score: float
    notes: int = 0


class NoteOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    num: int
    sub_question_id: str
    source_id: int
    quote: str
    summary: str
    relevance: float


class LibraryItem(BaseModel):
    run_id: uuid.UUID
    report_id: int
    title: str
    topic: str
    report_type: str
    approved_at: datetime | None
    approved_by: str | None
    sources: int
    domains: int
    support_rate: float | None
    tags: list[str]
    is_example: bool
    is_partial: bool


class LibraryList(BaseModel):
    items: list[LibraryItem]
    total: int


class EmailIn(BaseModel):
    recipients: list[Email] = Field(min_length=1, max_length=10)
    attach_pdf: bool = True


class DeliveryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    recipients: list[str]
    status: str
    error: str | None
    created_at: datetime
    sent_at: datetime | None

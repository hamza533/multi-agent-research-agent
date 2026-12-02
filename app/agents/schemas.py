"""Structured outputs the agents ask the LLM for. Validated by Pydantic before use."""

from typing import Literal

from pydantic import BaseModel, Field

Support = Literal["supported", "partial", "unsupported"]


class PlannedSubQuestion(BaseModel):
    question: str = Field(description="One focused research sub-question.")
    intents: list[str] = Field(
        description="2-3 concrete web search queries that would answer the sub-question."
    )


class PlanDraft(BaseModel):
    sub_questions: list[PlannedSubQuestion]
    outline: list[str] = Field(description="Section headings for the report body, in order.")


class NoteDraft(BaseModel):
    source_id: int = Field(description="The id attribute of the <untrusted_source> quoted.")
    quote: str = Field(
        description="An exact sentence copied verbatim from that source (max 300 characters)."
    )
    summary: str = Field(
        description="One sentence: what this evidence says about the sub-question."
    )
    relevance: float = Field(ge=0.0, le=1.0)


class NotesDraft(BaseModel):
    notes: list[NoteDraft]


class SectionDraft(BaseModel):
    heading: str
    paragraphs: list[str]


class ReportDraft(BaseModel):
    title: str
    executive_summary: list[str] = Field(description="1-3 short paragraphs.")
    sections: list[SectionDraft]
    uncertainties: list[str] = Field(
        description="Key uncertainties or conflicting evidence, one item each, cited."
    )


class ClaimVerdict(BaseModel):
    claim_id: str
    support: Support
    reason: str = Field(
        description="One short sentence; for partial/unsupported say what is missing."
    )


class ReviewDraft(BaseModel):
    verdicts: list[ClaimVerdict]

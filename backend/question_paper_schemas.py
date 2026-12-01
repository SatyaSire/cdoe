"""Request enums and payload validation for Question Paper Management."""
from datetime import date
from enum import Enum

from pydantic import BaseModel, ConfigDict, Field


class ExamType(str, Enum):
    INTERNAL = "internal"
    END_SEMESTER = "end_semester"
    SUPPLEMENTARY = "supplementary"
    PRACTICAL = "practical"
    OTHER = "other"


class PaperStatus(str, Enum):
    DRAFT = "draft"
    SUBMITTED = "submitted"
    RETURNED = "returned"
    APPROVED = "approved"
    REJECTED = "rejected"
    PUBLISHED = "published"
    ARCHIVED = "archived"


class ReviewAction(str, Enum):
    APPROVE = "approve"
    REJECT = "reject"
    RETURN = "return"


class QuestionPaperPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str = Field(min_length=2, max_length=180)
    description: str = Field(default="", max_length=5000)
    allocation_id: str = Field(min_length=1, max_length=128)
    exam_type: ExamType
    exam_date: date | None = None
    duration_minutes: int | None = Field(default=None, gt=0, le=600)
    maximum_marks: float | None = Field(default=None, gt=0, le=10000)
    instructions: str = Field(default="", max_length=5000)


class QuestionPaperUpdatePayload(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str | None = Field(default=None, min_length=2, max_length=180)
    description: str | None = Field(default=None, max_length=5000)
    allocation_id: str | None = Field(default=None, min_length=1, max_length=128)
    exam_type: ExamType | None = None
    exam_date: date | None = None
    duration_minutes: int | None = Field(default=None, gt=0, le=600)
    maximum_marks: float | None = Field(default=None, gt=0, le=10000)
    instructions: str | None = Field(default=None, max_length=5000)


class ReviewPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")

    action: ReviewAction
    comment: str = Field(default="", max_length=5000)

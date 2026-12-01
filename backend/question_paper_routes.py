"""Role-scoped Question Paper Management APIs."""
import logging
import uuid
from datetime import date
from typing import Literal

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile
from fastapi.responses import FileResponse
from pymongo.errors import DuplicateKeyError

from auth_core import get_current_user
from db import db
import resource_storage
from question_paper_schemas import (
    ExamType,
    PaperStatus,
    QuestionPaperPayload,
    QuestionPaperUpdatePayload,
    ReviewAction,
    ReviewPayload,
)
from question_paper_service import (
    PAPER_STATUSES,
    SORT_FIELDS,
    academic_snapshot,
    allocation_options,
    audit_event,
    faculty_can_manage,
    list_query,
    now_iso,
    paper_accessible,
    paper_record,
    public_paper,
    public_version,
    role_allocation_ids,
)

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/question-papers", tags=["Question papers"])
ALLOWED_TABS = {
    "super_admin": {"all", "review", "published", "archived"},
    "faculty": {"all", "mine", "published"},
    "student": {"published"},
}
EDITABLE_STATUSES = {"draft", "returned"}
REVISION_SOURCE_STATUSES = {"approved", "rejected", "published", "archived"}
REVIEW_TRANSITIONS = {
    "approve": "approved",
    "reject": "rejected",
    "return": "returned",
}


def fail(status, code, message):
    raise HTTPException(
        status_code=status, detail={"code": code, "message": message},
    )


async def question_paper_user(user=Depends(get_current_user)):
    role = user.get("active_role")
    if role not in ALLOWED_TABS:
        fail(403, "ACCESS_DENIED", "Your workspace cannot access Question Papers.")
    if role == "student" and user.get("status") != "approved":
        fail(403, "NOT_APPROVED", "Approved student registration is required to access question papers.")
    return user


def validate_title(payload):
    if len(payload.title.strip()) < 2:
        fail(422, "INVALID_TITLE", "A question paper title must contain at least two non-space characters.")


async def validate_payload(payload, user):
    validate_title(payload)
    if user.get("active_role") == "student":
        fail(403, "ACCESS_DENIED", "Students cannot create or edit question papers.")
    if user.get("active_role") == "faculty" and not faculty_can_manage(user):
        fail(403, "UPLOAD_NOT_PERMITTED", "Your faculty account is not permitted to manage question papers.")
    context = await academic_snapshot(payload.allocation_id)
    if not context:
        fail(422, "INVALID_ALLOCATION", "Select an active allocation with valid academic references.")
    if user.get("active_role") == "faculty":
        allocation_ids = await role_allocation_ids(user)
        if payload.allocation_id not in (allocation_ids or set()):
            fail(403, "ALLOCATION_NOT_ASSIGNED", "Faculty question papers must use an active assigned subject.")
    return context


async def accessible_paper(paper_id, user):
    paper = await db.question_papers.find_one({"id": paper_id}, {"_id": 0})
    if not paper or not await paper_accessible(paper, user):
        fail(404, "NOT_FOUND", "Question paper not found.")
    return paper


def require_faculty_owner(paper, user):
    if user.get("active_role") == "faculty" and paper.get("created_by") != user.get("id"):
        fail(403, "NOT_PAPER_OWNER", "Faculty can edit or submit only their own question papers.")


async def visible_history(paper, user):
    query = {"family_id": paper["family_id"]}
    if user.get("active_role") == "student":
        query["status"] = "published"
    rows = await db.question_papers.find(query, {"_id": 0}).sort(
        [("version", -1), ("id", 1)]
    ).to_list(100)
    versions = [
        public_version(
            row,
            include_creator=(
                user.get("active_role") == "super_admin"
                or row.get("created_by") == user.get("id")
            ),
        )
        for row in rows
    ]
    reviews = []
    if user.get("active_role") != "student":
        for row in rows:
            if user.get("active_role") == "super_admin" or row.get("created_by") == user.get("id"):
                reviews.extend(row.get("review_history", []))
    return versions, reviews


async def public_detail(paper, user):
    versions, _ = await visible_history(paper, user)
    return public_paper(paper, user, version_history=versions)


async def save_uploaded_paper(payload, user, file, family_id=None,
                              version=1, previous_version_id=None):
    context = await validate_payload(payload, user)
    file_data = await resource_storage.store_upload(file)
    if not resource_storage.SAFE_KEY.fullmatch(file_data.get("storage_key", "")):
        try:
            resource_storage.remove_file(file_data.get("storage_key", ""))
        except Exception:
            logger.exception("Unsafe question paper upload cleanup failed")
        fail(503, "STORAGE_UNAVAILABLE", "Question paper storage returned an invalid file key.")
    paper = paper_record(
        payload, user, context, file_data=file_data, family_id=family_id,
        version=version, previous_version_id=previous_version_id,
    )
    try:
        await db.question_papers.insert_one(paper)
    except Exception as exc:
        try:
            resource_storage.remove_file(file_data["storage_key"])
        except Exception:
            logger.exception("Question paper upload cleanup failed after metadata failure")
        logger.exception("Unable to persist question paper metadata")
        fail(503, "PAPER_SAVE_FAILED", "Question paper metadata could not be saved.")
    return paper


def form_payload(title, description, allocation_id, exam_type, exam_date,
                 duration_minutes, maximum_marks, instructions):
    return QuestionPaperPayload(
        title=title,
        description=description,
        allocation_id=allocation_id,
        exam_type=exam_type,
        exam_date=exam_date,
        duration_minutes=duration_minutes,
        maximum_marks=maximum_marks,
        instructions=instructions,
    )


@router.get("/meta")
async def meta(user=Depends(question_paper_user)):
    role = user["active_role"]
    can_create = role == "super_admin" or (
        role == "faculty" and faculty_can_manage(user)
    )
    return {
        "allocations": await allocation_options(user),
        "tabs": sorted(ALLOWED_TABS[role]),
        "exam_types": [item.value for item in ExamType],
        "statuses": [item.value for item in PaperStatus],
        "review_actions": [item.value for item in ReviewAction],
        "can_create": can_create,
        "can_review": role == "super_admin",
        "can_publish": role == "super_admin",
        "can_archive": role == "super_admin",
        "max_upload_bytes": resource_storage.MAX_UPLOAD_BYTES,
        "upload_types": [
            {"extension": extension, "mime_types": sorted(mime_types)}
            for extension, mime_types in sorted(resource_storage.ALLOWED_TYPES.items())
        ],
    }


@router.get("/summary")
async def summary(user=Depends(question_paper_user)):
    query = (
        {} if user["active_role"] == "super_admin"
        else await list_query(user, {"tab": "all"})
    )
    counts = {
        status: await db.question_papers.count_documents({
            "$and": [query, {"status": status}],
        })
        for status in PAPER_STATUSES
    }
    return {
        "summary": {
            "total": sum(counts.values()),
            "by_status": counts,
        },
    }


@router.get("")
async def list_question_papers(
    tab: str | None = None,
    search: str = "",
    status_filter: str | None = None,
    exam_type: str | None = None,
    programme_id: str | None = None,
    academic_year_id: str | None = None,
    batch_id: str | None = None,
    semester_id: str | None = None,
    subject_id: str | None = None,
    allocation_id: str | None = None,
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    sort: str = "created_at",
    sort_order: Literal["asc", "desc"] = "desc",
    user=Depends(question_paper_user),
):
    role = user["active_role"]
    tab = tab or ("published" if role == "student" else "all")
    if tab not in ALLOWED_TABS[role]:
        fail(422, "INVALID_TAB", "Choose a tab available to your role.")
    if status_filter and status_filter not in PAPER_STATUSES:
        fail(422, "INVALID_STATUS", "Choose a valid question paper status.")
    if exam_type and exam_type not in {item.value for item in ExamType}:
        fail(422, "INVALID_EXAM_TYPE", "Choose a valid exam type.")
    if sort not in SORT_FIELDS:
        fail(422, "INVALID_SORT", "Choose a supported question paper sort field.")

    filters = {
        "tab": tab,
        "search": search,
        "status_filter": status_filter,
        "exam_type": exam_type,
        "programme_id": programme_id,
        "academic_year_id": academic_year_id,
        "batch_id": batch_id,
        "semester_id": semester_id,
        "subject_id": subject_id,
        "allocation_id": allocation_id,
    }
    query = await list_query(user, filters)
    total = await db.question_papers.count_documents(query)
    direction = -1 if sort_order == "desc" else 1
    rows = await db.question_papers.find(query, {"_id": 0}).sort(
        [(sort, direction), ("id", 1)]
    ).skip((page - 1) * page_size).limit(page_size).to_list(page_size)
    return {
        "question_papers": [
            public_paper(paper, user, include_workflow=False) for paper in rows
        ],
        "pagination": {
            "page": page,
            "page_size": page_size,
            "total": total,
            "pages": max(1, (total + page_size - 1) // page_size),
        },
    }


@router.post("", status_code=201)
async def create_question_paper(
    payload: QuestionPaperPayload,
    user=Depends(question_paper_user),
):
    context = await validate_payload(payload, user)
    paper = paper_record(payload, user, context)
    try:
        await db.question_papers.insert_one(paper)
    except Exception:
        logger.exception("Unable to persist question paper metadata")
        fail(503, "PAPER_SAVE_FAILED", "Question paper metadata could not be saved.")
    return {"question_paper": await public_detail(paper, user)}


@router.post("/upload", status_code=201)
async def upload_question_paper(
    title: str = Form(..., min_length=2, max_length=180),
    allocation_id: str = Form(...),
    exam_type: ExamType = Form(...),
    description: str = Form(""),
    exam_date: date | None = Form(None),
    duration_minutes: int | None = Form(None, gt=0, le=600),
    maximum_marks: float | None = Form(None, gt=0, le=10000),
    instructions: str = Form(""),
    file: UploadFile = File(...),
    user=Depends(question_paper_user),
):
    payload = form_payload(
        title, description, allocation_id, exam_type, exam_date,
        duration_minutes, maximum_marks, instructions,
    )
    paper = await save_uploaded_paper(payload, user, file)
    return {"question_paper": await public_detail(paper, user)}


@router.get("/{paper_id}/versions")
async def question_paper_versions(
    paper_id: str,
    user=Depends(question_paper_user),
):
    paper = await accessible_paper(paper_id, user)
    versions, reviews = await visible_history(paper, user)
    return {"versions": versions, "reviews": reviews}


@router.get("/{paper_id}")
async def question_paper_detail(
    paper_id: str,
    user=Depends(question_paper_user),
):
    paper = await accessible_paper(paper_id, user)
    return {"question_paper": await public_detail(paper, user)}


@router.put("/{paper_id}")
async def update_question_paper(
    paper_id: str,
    payload: QuestionPaperUpdatePayload,
    user=Depends(question_paper_user),
):
    paper = await accessible_paper(paper_id, user)
    require_faculty_owner(paper, user)
    if paper.get("status") not in EDITABLE_STATUSES or not paper.get("is_current", True):
        fail(409, "DRAFT_ONLY", "Only the current draft or returned question paper can be edited.")
    changes = payload.model_dump(exclude_unset=True)
    if not changes:
        fail(422, "EMPTY_UPDATE", "Provide at least one question paper field to update.")
    candidate = {
        field: paper.get(field)
        for field in (
            "title", "description", "allocation_id", "exam_type", "exam_date",
            "duration_minutes", "maximum_marks", "instructions",
        )
    }
    candidate.update(changes)
    complete_payload = QuestionPaperPayload(**candidate)
    context = await validate_payload(complete_payload, user)
    values = complete_payload.model_dump()
    values["exam_type"] = complete_payload.exam_type.value
    values["exam_date"] = (
        complete_payload.exam_date.isoformat() if complete_payload.exam_date else None
    )
    now = now_iso()
    lifecycle_history = [
        *paper.get("lifecycle_history", []),
        audit_event(user, "draft_updated", now),
    ]
    result = await db.question_papers.update_one(
        {
            "id": paper_id,
            "status": paper["status"],
            "version": paper.get("version", 1),
            "is_current": paper.get("is_current", True),
            "updated_at": paper.get("updated_at"),
        },
        {"$set": {
            **values, **context, "updated_at": now,
            "lifecycle_history": lifecycle_history,
        }},
    )
    if not result.matched_count:
        fail(409, "INVALID_TRANSITION", "The question paper changed before it could be edited.")
    updated = await db.question_papers.find_one({"id": paper_id}, {"_id": 0})
    return {"question_paper": await public_detail(updated, user)}


@router.post("/{paper_id}/submit")
async def submit_question_paper(
    paper_id: str,
    user=Depends(question_paper_user),
):
    paper = await accessible_paper(paper_id, user)
    require_faculty_owner(paper, user)
    if user["active_role"] == "faculty" and not faculty_can_manage(user):
        fail(403, "UPLOAD_NOT_PERMITTED", "Your faculty account is not permitted to submit question papers.")
    if paper.get("status") not in EDITABLE_STATUSES or not paper.get("is_current", True):
        fail(409, "INVALID_TRANSITION", "Only the current draft or returned question paper can be submitted.")
    if not paper.get("storage_key"):
        fail(422, "DOCUMENT_REQUIRED", "Upload a question paper document before submission.")
    now = now_iso()
    lifecycle_history = [
        *paper.get("lifecycle_history", []),
        audit_event(user, "submitted", now),
    ]
    result = await db.question_papers.update_one(
        {
            "id": paper_id,
            "status": paper["status"],
            "version": paper.get("version", 1),
            "is_current": True,
            "updated_at": paper.get("updated_at"),
        },
        {"$set": {
            "status": "submitted",
            "submitted_by": user["id"],
            "submitted_at": now,
            "updated_at": now,
            "lifecycle_history": lifecycle_history,
        }},
    )
    if not result.matched_count:
        fail(409, "INVALID_TRANSITION", "The question paper changed before it could be submitted.")
    updated = await db.question_papers.find_one({"id": paper_id}, {"_id": 0})
    return {"question_paper": await public_detail(updated, user)}


@router.post("/{paper_id}/upload")
async def attach_question_paper_document(
    paper_id: str,
    file: UploadFile = File(...),
    user=Depends(question_paper_user),
):
    paper = await accessible_paper(paper_id, user)
    require_faculty_owner(paper, user)
    if paper.get("status") not in EDITABLE_STATUSES or not paper.get("is_current", True):
        fail(409, "DRAFT_ONLY", "A document can be attached only to the current draft or returned question paper.")
    if user["active_role"] == "faculty" and not faculty_can_manage(user):
        fail(403, "UPLOAD_NOT_PERMITTED", "Your faculty account is not permitted to upload question papers.")
    file_data = await resource_storage.store_upload(file)
    if not resource_storage.SAFE_KEY.fullmatch(file_data.get("storage_key", "")):
        try:
            resource_storage.remove_file(file_data.get("storage_key", ""))
        except Exception:
            logger.exception("Unsafe question paper attachment cleanup failed")
        fail(503, "STORAGE_UNAVAILABLE", "Question paper storage returned an invalid file key.")
    now = now_iso()
    lifecycle_history = [
        *paper.get("lifecycle_history", []),
        audit_event(user, "document_attached", now),
    ]
    try:
        result = await db.question_papers.update_one(
            {
                "id": paper_id,
                "status": paper["status"],
                "version": paper.get("version", 1),
                "is_current": True,
                "updated_at": paper.get("updated_at"),
            },
            {"$set": {
                "file_name": file_data["file_name"],
                "file_size": file_data["file_size"],
                "mime_type": file_data["mime_type"],
                "storage_key": file_data["storage_key"],
                "sha256": file_data["sha256"],
                "updated_at": now,
                "lifecycle_history": lifecycle_history,
            }},
        )
    except Exception:
        try:
            resource_storage.remove_file(file_data["storage_key"])
        except Exception:
            logger.exception("Question paper attachment cleanup failed after a database error")
        logger.exception("Unable to attach question paper document")
        fail(503, "PAPER_SAVE_FAILED", "Question paper document could not be attached.")
    if not result.matched_count:
        try:
            resource_storage.remove_file(file_data["storage_key"])
        except Exception:
            logger.exception("Question paper attachment cleanup failed after a conflict")
        fail(409, "INVALID_TRANSITION", "The question paper changed before its document could be attached.")
    if paper.get("storage_key"):
        try:
            resource_storage.remove_file(paper["storage_key"])
        except Exception:
            logger.exception("Replaced question paper draft file cleanup failed")
    updated = await db.question_papers.find_one({"id": paper_id}, {"_id": 0})
    return {"question_paper": await public_detail(updated, user)}


@router.post("/{paper_id}/review")
async def review_question_paper(
    paper_id: str,
    payload: ReviewPayload,
    user=Depends(question_paper_user),
):
    if user["active_role"] != "super_admin":
        fail(403, "ACCESS_DENIED", "Only administrators can review question papers.")
    paper = await accessible_paper(paper_id, user)
    if paper.get("created_by") == user.get("id"):
        fail(403, "SELF_REVIEW_NOT_ALLOWED", "Question paper authors cannot review their own submissions.")
    if paper.get("status") != "submitted" or not paper.get("is_current", True):
        fail(409, "INVALID_TRANSITION", "Only a current submitted question paper can be reviewed.")
    action = payload.action.value
    comment = payload.comment.strip()
    if action in {"reject", "return"} and not comment:
        fail(422, "REVIEW_COMMENT_REQUIRED", "A comment is required when rejecting or returning a paper.")
    now = now_iso()
    target_status = REVIEW_TRANSITIONS[action]
    review = {
        "id": str(uuid.uuid4()),
        "action": action,
        "comment": comment,
        "reviewer_id": user["id"],
        "reviewer_name": user.get("full_name") or user["id"],
        "from_status": "submitted",
        "to_status": target_status,
        "created_at": now,
    }
    lifecycle_history = [
        *paper.get("lifecycle_history", []),
        audit_event(user, f"review_{action}", now, comment),
    ]
    result = await db.question_papers.update_one(
        {"id": paper_id, "status": "submitted", "is_current": True},
        {"$set": {
            "status": target_status,
            "review_history": [*paper.get("review_history", []), review],
            "lifecycle_history": lifecycle_history,
            "updated_at": now,
        }},
    )
    if not result.matched_count:
        fail(409, "INVALID_TRANSITION", "The question paper changed before it could be reviewed.")
    updated = await db.question_papers.find_one({"id": paper_id}, {"_id": 0})
    return {"question_paper": await public_detail(updated, user)}


@router.post("/{paper_id}/publish")
async def publish_question_paper(
    paper_id: str,
    user=Depends(question_paper_user),
):
    if user["active_role"] != "super_admin":
        fail(403, "ACCESS_DENIED", "Only administrators can publish question papers.")
    paper = await accessible_paper(paper_id, user)
    if paper.get("status") != "approved" or not paper.get("is_current", True):
        fail(409, "INVALID_TRANSITION", "Only a current approved question paper can be published.")
    if not paper.get("storage_key"):
        fail(422, "DOCUMENT_REQUIRED", "Upload a question paper document before publication.")

    now = now_iso()
    previous_published = await db.question_papers.find(
        {"family_id": paper["family_id"], "status": "published", "id": {"$ne": paper_id}},
        {"_id": 0},
    ).to_list(100)
    archived = []
    for previous in previous_published:
        result = await db.question_papers.update_one(
            {"id": previous["id"], "status": "published"},
            {"$set": {
                "status": "archived",
                "archived_at": now,
                "archived_by": user["id"],
                "updated_at": now,
                "is_current": False,
                "lifecycle_history": [
                    *previous.get("lifecycle_history", []),
                    audit_event(user, "superseded_by_publication", now),
                ],
            }},
        )
        if not result.matched_count:
            for row in archived:
                await db.question_papers.update_one(
                    {"id": row["id"], "status": "archived"},
                    {"$set": {
                        "status": "published",
                        "archived_at": row.get("archived_at"),
                        "archived_by": row.get("archived_by"),
                        "updated_at": row.get("updated_at"),
                        "is_current": row.get("is_current", False),
                        "lifecycle_history": row.get("lifecycle_history", []),
                    }},
                )
            fail(409, "PUBLISH_CONFLICT", "A prior version changed before publication.")
        archived.append(previous)

    result = await db.question_papers.update_one(
        {"id": paper_id, "status": "approved", "is_current": True},
        {"$set": {
            "status": "published",
            "published_at": now,
            "published_by": user["id"],
            "updated_at": now,
            "lifecycle_history": [
                *paper.get("lifecycle_history", []),
                audit_event(user, "published", now),
            ],
        }},
    )
    if not result.matched_count:
        for row in archived:
            await db.question_papers.update_one(
                {"id": row["id"], "status": "archived"},
                {"$set": {
                    "status": "published",
                    "archived_at": row.get("archived_at"),
                    "archived_by": row.get("archived_by"),
                    "updated_at": row.get("updated_at"),
                    "is_current": row.get("is_current", False),
                    "lifecycle_history": row.get("lifecycle_history", []),
                }},
            )
        fail(409, "INVALID_TRANSITION", "The question paper changed before it could be published.")
    updated = await db.question_papers.find_one({"id": paper_id}, {"_id": 0})
    return {"question_paper": await public_detail(updated, user)}


@router.post("/{paper_id}/archive")
async def archive_question_paper(
    paper_id: str,
    user=Depends(question_paper_user),
):
    if user["active_role"] != "super_admin":
        fail(403, "ACCESS_DENIED", "Only administrators can archive question papers.")
    paper = await accessible_paper(paper_id, user)
    if paper.get("status") != "published" or not paper.get("is_current", True):
        fail(409, "INVALID_TRANSITION", "Only a current published question paper can be archived.")
    now = now_iso()
    result = await db.question_papers.update_one(
        {"id": paper_id, "status": "published", "is_current": True},
        {"$set": {
            "status": "archived",
            "archived_at": now,
            "archived_by": user["id"],
            "updated_at": now,
            "lifecycle_history": [
                *paper.get("lifecycle_history", []),
                audit_event(user, "archived", now),
            ],
        }},
    )
    if not result.matched_count:
        fail(409, "INVALID_TRANSITION", "The question paper changed before it could be archived.")
    updated = await db.question_papers.find_one({"id": paper_id}, {"_id": 0})
    return {"question_paper": await public_detail(updated, user)}


@router.post("/{paper_id}/restore")
async def restore_question_paper(
    paper_id: str,
    user=Depends(question_paper_user),
):
    if user["active_role"] != "super_admin":
        fail(403, "ACCESS_DENIED", "Only administrators can restore question papers.")
    paper = await accessible_paper(paper_id, user)
    if paper.get("status") != "archived" or not paper.get("is_current", True):
        fail(409, "INVALID_TRANSITION", "Only a current archived question paper can be restored.")
    published = await db.question_papers.find_one(
        {"family_id": paper["family_id"], "status": "published", "id": {"$ne": paper_id}},
        {"_id": 0},
    )
    if published:
        fail(409, "PUBLISH_CONFLICT", "Another version of this question paper is already published.")
    now = now_iso()
    result = await db.question_papers.update_one(
        {"id": paper_id, "status": "archived", "is_current": True},
        {"$set": {
            "status": "published",
            "published_at": now,
            "published_by": user["id"],
            "archived_at": None,
            "archived_by": None,
            "updated_at": now,
            "lifecycle_history": [
                *paper.get("lifecycle_history", []),
                audit_event(user, "restored", now),
            ],
        }},
    )
    if not result.matched_count:
        fail(409, "INVALID_TRANSITION", "The question paper changed before it could be restored.")
    updated = await db.question_papers.find_one({"id": paper_id}, {"_id": 0})
    return {"question_paper": await public_detail(updated, user)}


@router.post("/{paper_id}/versions", status_code=201)
async def create_question_paper_version(
    paper_id: str,
    title: str = Form(..., min_length=2, max_length=180),
    allocation_id: str = Form(...),
    exam_type: ExamType = Form(...),
    description: str = Form(""),
    exam_date: date | None = Form(None),
    duration_minutes: int | None = Form(None, gt=0, le=600),
    maximum_marks: float | None = Form(None, gt=0, le=10000),
    instructions: str = Form(""),
    file: UploadFile = File(...),
    user=Depends(question_paper_user),
):
    source = await accessible_paper(paper_id, user)
    if user.get("active_role") == "faculty":
        require_faculty_owner(source, user)
        if not faculty_can_manage(user):
            fail(403, "UPLOAD_NOT_PERMITTED", "Your faculty account is not permitted to create revisions.")
    if not source.get("is_current", True) or source.get("status") not in REVISION_SOURCE_STATUSES:
        fail(409, "INVALID_TRANSITION", "A revision can be created only from the current approved or finalized version.")
    payload = form_payload(
        title, description, allocation_id, exam_type, exam_date,
        duration_minutes, maximum_marks, instructions,
    )
    if payload.allocation_id != source.get("allocation_id"):
        fail(422, "ALLOCATION_IMMUTABLE", "A revision must retain the original subject allocation.")
    context = await validate_payload(payload, user)
    history = await db.question_papers.find(
        {"family_id": source["family_id"]}, {"_id": 0, "version": 1}
    ).to_list(100)
    next_version = max((row.get("version", 0) for row in history), default=0) + 1
    file_data = await resource_storage.store_upload(file)
    if not resource_storage.SAFE_KEY.fullmatch(file_data.get("storage_key", "")):
        try:
            resource_storage.remove_file(file_data.get("storage_key", ""))
        except Exception:
            logger.exception("Unsafe question paper revision cleanup failed")
        fail(503, "STORAGE_UNAVAILABLE", "Question paper storage returned an invalid file key.")

    source_lifecycle_history = [
        *source.get("lifecycle_history", []),
        audit_event(user, "revision_created", now_iso(), f"Version {next_version} created."),
    ]
    try:
        changed = await db.question_papers.update_one(
            {
                "id": source["id"],
                "status": source["status"],
                "version": source.get("version", 1),
                "is_current": True,
            },
            {"$set": {
                "is_current": False,
                "updated_at": now_iso(),
                "lifecycle_history": source_lifecycle_history,
            }},
        )
    except Exception:
        try:
            resource_storage.remove_file(file_data["storage_key"])
        except Exception:
            logger.exception("Question paper revision cleanup failed after a database error")
        logger.exception("Unable to mark the previous question paper version")
        fail(503, "PAPER_SAVE_FAILED", "Question paper revision could not be created.")
    if not changed.matched_count:
        try:
            resource_storage.remove_file(file_data["storage_key"])
        except Exception:
            logger.exception("Question paper revision cleanup failed after a conflict")
        fail(409, "VERSION_CONFLICT", "The question paper changed before a revision could be created.")

    paper = paper_record(
        payload, user, context, file_data=file_data,
        family_id=source["family_id"], version=next_version,
        previous_version_id=source["id"],
    )
    try:
        await db.question_papers.insert_one(paper)
    except DuplicateKeyError:
        try:
            await db.question_papers.update_one(
                {"id": source["id"], "is_current": False},
                {"$set": {
                    "is_current": True,
                    "updated_at": source.get("updated_at"),
                    "lifecycle_history": source.get("lifecycle_history", []),
                }},
            )
        except Exception:
            logger.exception("Unable to restore the previous version after a duplicate")
        try:
            resource_storage.remove_file(file_data["storage_key"])
        except Exception:
            logger.exception("Duplicate question paper revision cleanup failed")
        fail(409, "VERSION_CONFLICT", "A question paper revision already exists.")
    except Exception:
        try:
            await db.question_papers.update_one(
                {"id": source["id"], "is_current": False},
                {"$set": {
                    "is_current": True,
                    "updated_at": source.get("updated_at"),
                    "lifecycle_history": source.get("lifecycle_history", []),
                }},
            )
        except Exception:
            logger.exception("Unable to restore the previous version after a save failure")
        try:
            resource_storage.remove_file(file_data["storage_key"])
        except Exception:
            logger.exception("Question paper revision cleanup failed after metadata failure")
        logger.exception("Unable to persist question paper revision")
        fail(503, "PAPER_SAVE_FAILED", "Question paper revision could not be saved.")
    return {"question_paper": await public_detail(paper, user)}


@router.get("/{paper_id}/download")
async def download_question_paper(
    paper_id: str,
    user=Depends(question_paper_user),
):
    paper = await accessible_paper(paper_id, user)
    storage_key = paper.get("storage_key")
    if not storage_key:
        fail(404, "DOCUMENT_NOT_FOUND", "Question paper document not found.")
    path = resource_storage.resolve_storage_key(storage_key)
    if not path.is_file():
        fail(404, "DOCUMENT_NOT_FOUND", "Question paper document not found.")
    return FileResponse(
        path,
        filename=paper.get("file_name") or "question-paper",
        media_type=paper.get("mime_type") or "application/octet-stream",
    )

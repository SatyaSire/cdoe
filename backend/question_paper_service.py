"""Question paper academic scope, access, snapshots, and Mongo query helpers."""
import re
import uuid
from datetime import datetime, timezone

from db import db
from resource_service import (
    academic_options,
    faculty_allocation_ids,
    student_allocation_ids,
    valid_allocation,
)


PAPER_STATUSES = (
    "draft", "submitted", "returned", "approved", "rejected", "published", "archived",
)
SORT_FIELDS = {
    "created_at", "updated_at", "title", "exam_date", "status", "version",
}
FACULTY_UPLOAD_PERMISSION = "upload_study_materials"


def now_iso():
    return datetime.now(timezone.utc).isoformat()


def audit_event(user, action, at, comment=""):
    return {
        "id": str(uuid.uuid4()),
        "action": action,
        "actor_id": user["id"],
        "actor_name": user.get("full_name") or user["id"],
        "created_at": at,
        "comment": comment,
    }


def combine_query(*parts):
    clauses = [part for part in parts if part]
    if not clauses:
        return {}
    return clauses[0] if len(clauses) == 1 else {"$and": clauses}


def faculty_can_manage(user):
    profile = user.get("faculty_profile") or {}
    return FACULTY_UPLOAD_PERMISSION in profile.get("permissions", [])


async def role_allocation_ids(user):
    role = user.get("active_role")
    if role == "faculty":
        return await faculty_allocation_ids(user)
    if role == "student":
        return await student_allocation_ids(user)
    return None


async def paper_accessible(paper, user):
    role = user.get("active_role")
    if role == "super_admin":
        return True
    allocation_ids = await role_allocation_ids(user)
    if paper.get("allocation_id") not in (allocation_ids or set()):
        return False
    if role == "faculty":
        if paper.get("status") in {"draft", "returned", "rejected"}:
            return paper.get("created_by") == user.get("id")
        return paper.get("status") in {
            "submitted", "approved", "published", "archived",
        }
    if role == "student":
        return (
            user.get("status") == "approved"
            and paper.get("status") == "published"
        )
    return False


async def list_query(user, filters):
    role = user.get("active_role")
    tab = filters.get("tab") or "all"
    if role == "super_admin":
        if tab == "archived":
            query = {"status": "archived"}
        elif tab == "published":
            query = {"status": "published"}
        else:
            query = {"is_current": True}
        if tab == "review":
            query["status"] = "submitted"
    elif role == "faculty":
        allocation_ids = list(await faculty_allocation_ids(user))
        query = {"allocation_id": {"$in": allocation_ids}}
        if tab == "mine":
            query["created_by"] = user["id"]
            query["is_current"] = True
        elif tab == "published":
            query["status"] = "published"
        else:
            query["$or"] = [
                {"is_current": True, "$or": [
                    {"created_by": user["id"]},
                    {"status": {"$in": [
                        "submitted", "approved", "published", "archived",
                    ]}},
                ]},
                {"status": "published"},
            ]
    else:
        allocation_ids = list(await student_allocation_ids(user))
        query = {
            "allocation_id": {"$in": allocation_ids},
            "status": "published",
        }

    clauses = [query]
    for field in (
        "status_filter", "exam_type", "programme_id", "academic_year_id",
        "batch_id", "semester_id", "subject_id", "allocation_id",
    ):
        value = filters.get(field)
        if value:
            mongo_field = "status" if field == "status_filter" else field
            clauses.append({mongo_field: value})
    search = (filters.get("search") or "").strip()
    if search:
        escaped = re.escape(search)
        clauses.append({"$or": [
            {"title": {"$regex": escaped, "$options": "i"}},
            {"description": {"$regex": escaped, "$options": "i"}},
            {"file_name": {"$regex": escaped, "$options": "i"}},
            {"academic_context.subject_name": {"$regex": escaped, "$options": "i"}},
            {"academic_context.subject_code": {"$regex": escaped, "$options": "i"}},
        ]})
    return combine_query(*clauses)


async def allocation_options(user):
    return await academic_options(user)


async def academic_snapshot(allocation_id):
    context = await valid_allocation(allocation_id)
    if not context:
        return None
    allocation = context["allocation"]
    programme = context["programme"]
    year = context["academic_year"]
    batch = context["batch"]
    semester = context["semester"]
    subject = context["subject"]
    return {
        "allocation_id": allocation["id"],
        "programme_id": programme["id"],
        "academic_year_id": year["id"],
        "batch_id": batch["id"],
        "semester_id": semester["id"],
        "subject_id": subject["id"],
        "academic_context": {
            "programme_name": programme.get("name"),
            "programme_code": programme.get("code"),
            "academic_year_name": year.get("name"),
            "batch_name": batch.get("name") or batch.get("code"),
            "batch_code": batch.get("code"),
            "semester_name": semester.get("name"),
            "semester_number": semester.get("number"),
            "subject_name": subject.get("name"),
            "subject_code": subject.get("code"),
        },
    }


def paper_record(payload, user, context, file_data=None, family_id=None,
                 version=1, previous_version_id=None):
    now = now_iso()
    values = payload.model_dump()
    values["exam_type"] = payload.exam_type.value
    values["exam_date"] = payload.exam_date.isoformat() if payload.exam_date else None
    return {
        "id": str(uuid.uuid4()),
        "family_id": family_id or str(uuid.uuid4()),
        "version": version,
        "is_current": True,
        "previous_version_id": previous_version_id,
        **values,
        **context,
        "file_name": file_data["file_name"] if file_data else None,
        "file_size": file_data["file_size"] if file_data else None,
        "mime_type": file_data["mime_type"] if file_data else None,
        "storage_key": file_data["storage_key"] if file_data else None,
        "sha256": file_data["sha256"] if file_data else None,
        "status": "draft",
        "created_by": user["id"],
        "created_by_name": user.get("full_name") or user["id"],
        "created_at": now,
        "updated_at": now,
        "submitted_by": None,
        "submitted_at": None,
        "review_history": [],
        "lifecycle_history": [audit_event(user, "draft_created", now)],
        "published_by": None,
        "published_at": None,
        "archived_by": None,
        "archived_at": None,
    }


def _document_metadata(paper):
    if not paper.get("storage_key"):
        return None
    return {
        "file_name": paper.get("file_name"),
        "file_size": paper.get("file_size"),
        "mime_type": paper.get("mime_type"),
        "download_url": f"/api/question-papers/{paper['id']}/download",
    }


def public_version(paper, include_creator=True):
    result = {
        "id": paper["id"],
        "family_id": paper.get("family_id"),
        "version": paper.get("version", 1),
        "is_current": bool(paper.get("is_current")),
        "previous_version_id": paper.get("previous_version_id"),
        "status": paper.get("status"),
        "title": paper.get("title"),
        "description": paper.get("description", ""),
        "exam_type": paper.get("exam_type"),
        "exam_date": paper.get("exam_date"),
        "duration_minutes": paper.get("duration_minutes"),
        "maximum_marks": paper.get("maximum_marks"),
        "instructions": paper.get("instructions", ""),
        "allocation_id": paper.get("allocation_id"),
        "programme_id": paper.get("programme_id"),
        "academic_year_id": paper.get("academic_year_id"),
        "batch_id": paper.get("batch_id"),
        "semester_id": paper.get("semester_id"),
        "subject_id": paper.get("subject_id"),
        "academic_context": paper.get("academic_context"),
        "created_at": paper.get("created_at"),
        "updated_at": paper.get("updated_at"),
        "submitted_at": paper.get("submitted_at"),
        "published_at": paper.get("published_at"),
        "archived_at": paper.get("archived_at"),
        "document": _document_metadata(paper),
    }
    if include_creator:
        result["created_by_name"] = paper.get("created_by_name")
        result["lifecycle_history"] = paper.get("lifecycle_history", [])
    return result


def public_paper(paper, user, version_history=None, include_workflow=True):
    result = {
        "id": paper["id"],
        "family_id": paper.get("family_id"),
        "version": paper.get("version", 1),
        "is_current": bool(paper.get("is_current")),
        "previous_version_id": paper.get("previous_version_id"),
        "title": paper.get("title"),
        "description": paper.get("description", ""),
        "exam_type": paper.get("exam_type"),
        "exam_date": paper.get("exam_date"),
        "duration_minutes": paper.get("duration_minutes"),
        "maximum_marks": paper.get("maximum_marks"),
        "instructions": paper.get("instructions", ""),
        "allocation_id": paper.get("allocation_id"),
        "programme_id": paper.get("programme_id"),
        "academic_year_id": paper.get("academic_year_id"),
        "batch_id": paper.get("batch_id"),
        "semester_id": paper.get("semester_id"),
        "subject_id": paper.get("subject_id"),
        "academic_context": paper.get("academic_context"),
        "status": paper.get("status"),
        "created_at": paper.get("created_at"),
        "updated_at": paper.get("updated_at"),
        "submitted_at": paper.get("submitted_at"),
        "published_at": paper.get("published_at"),
        "archived_at": paper.get("archived_at"),
        "document": _document_metadata(paper),
    }
    if user.get("active_role") != "student":
        result["created_by_name"] = paper.get("created_by_name")
        result["created_by"] = paper.get("created_by")
    if include_workflow:
        can_view_reviews = (
            user.get("active_role") == "super_admin"
            or paper.get("created_by") == user.get("id")
        )
        result["review_history"] = (
            paper.get("review_history", []) if can_view_reviews else []
        )
        result["lifecycle_history"] = (
            paper.get("lifecycle_history", []) if can_view_reviews else []
        )
    if version_history is not None:
        result["version_history"] = version_history
    return result

"""Super Admin faculty assignment lifecycle and teaching coverage APIs."""
import uuid
from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel

from auth_core import require_roles
from db import db
from faculty_assignment_service import (
    active_offerings, allocation_context, assignment_rows, current_coverage,
    faculty_is_active, now_iso,
)

router = APIRouter(prefix="/admin/faculty-assignments", tags=["Faculty assignments"])
ASSIGNMENT_STATUSES = {"active", "completed", "cancelled"}


class AssignmentPayload(BaseModel):
    faculty_id: str
    allocation_id: str
    start_date: date | None = None
    end_date: date | None = None


class AssignmentStatusPayload(BaseModel):
    status: str


def fail(status, code, message):
    raise HTTPException(status_code=status, detail={"code": code, "message": message})


def filter_contexts(contexts, filters):
    return [
        row for row in contexts
        if all(not filters.get(key) or row["allocation"].get(key) == filters[key]
               for key in ("programme_id", "academic_year_id", "batch_id", "semester_id"))
    ]


async def valid_payload(payload):
    errors = {}
    faculty = await db.users.find_one(
        {"id": payload.faculty_id, "role": "faculty"}, {"_id": 0})
    if not faculty:
        errors["faculty_id"] = "Select an existing faculty member."
    elif not faculty_is_active(faculty):
        errors["faculty_id"] = "Select an active faculty member."

    allocation = await db.subject_allocations.find_one(
        {"id": payload.allocation_id}, {"_id": 0})
    context = await allocation_context(allocation)
    if not context:
        errors["allocation_id"] = "Select an active allocation with valid academic references."
    effective_start = payload.start_date or date.today()
    if payload.end_date and payload.end_date < effective_start:
        errors["end_date"] = "End date must be on or after the start date."
    if errors:
        raise HTTPException(status_code=422, detail={"code": "VALIDATION", "errors": errors})
    return faculty, context


async def locate_assignment(assignment_id):
    faculty_rows = await db.users.find({"role": "faculty"}, {"_id": 0}).to_list(10000)
    for faculty in faculty_rows:
        profile = faculty.get("faculty_profile") or {}
        assignments = profile.get("assignments") or profile.get("assigned_subjects") or []
        index = next((i for i, row in enumerate(assignments)
                      if row.get("id") == assignment_id), None)
        if index is not None:
            return faculty, profile, assignments, index
    fail(404, "NOT_FOUND", "Faculty assignment not found.")


async def reject_duplicate(faculty_id, allocation_id, exclude_id=None):
    rows, _ = await assignment_rows({"allocation_id": allocation_id})
    if any(row["faculty_id"] == faculty_id and row["status"] == "active"
           and row["id"] != exclude_id for row in rows):
        fail(409, "DUPLICATE_ASSIGNMENT",
             "This faculty member already has an active assignment for this subject offering.")


def assignment_record(payload, faculty, context, actor, existing=None):
    now = now_iso()
    allocation = context["allocation"]
    start = payload.start_date or date.today()
    record = {
        **(existing or {}),
        "id": (existing or {}).get("id") or str(uuid.uuid4()),
        "faculty_id": faculty["id"],
        "programme_id": allocation["programme_id"],
        "academic_year_id": allocation["academic_year_id"],
        "batch_id": allocation["batch_id"],
        "semester_id": allocation["semester_id"],
        "subject_id": allocation["subject_id"],
        "allocation_id": allocation["id"],
        "code": context["subject"]["code"],
        "name": context["subject"]["name"],
        "admission_year": context["academic_year"]["name"],
        "batch": context["batch"]["code"],
        "semester": context["semester"]["number"],
        "status": (existing or {}).get("status", "active"),
        "start_date": start.isoformat(),
        "assignment_date": start.isoformat(),
        "end_date": payload.end_date.isoformat() if payload.end_date else None,
        "created_at": (existing or {}).get("created_at") or now,
        "created_by": (existing or {}).get("created_by") or actor,
        "updated_at": now,
    }
    return record


def event(action, actor, before=None, after=None):
    return {
        "action": action,
        "actor_id": actor,
        "at": now_iso(),
        "before": before,
        "after": after,
    }


async def save_assignments(faculty, profile, assignments):
    profile["assignments"] = assignments
    profile["assigned_subjects"] = assignments
    await db.users.update_one({"id": faculty["id"]}, {"$set": {
        "faculty_profile": profile, "updated_at": now_iso(),
    }})


@router.get("/meta")
async def meta(user=Depends(require_roles("super_admin"))):
    contexts = await active_offerings()
    faculties = await db.users.find({"role": "faculty"}, {
        "_id": 0, "id": 1, "full_name": 1, "status": 1, "is_active": 1,
        "faculty_profile.faculty_id": 1,
    }).sort("full_name", 1).to_list(10000)
    return {
        "programmes": await db.programmes.find(
            {"status": {"$ne": "archived"}}, {"_id": 0}).sort("name", 1).to_list(500),
        "academic_years": await db.academic_years.find(
            {"status": {"$ne": "archived"}}, {"_id": 0}).sort("name", 1).to_list(500),
        "batches": await db.batches.find(
            {"status": {"$ne": "archived"}}, {"_id": 0}).sort("code", 1).to_list(1000),
        "semesters": await db.semesters.find(
            {"status": {"$ne": "archived"}}, {"_id": 0}).sort(
                [("batch_id", 1), ("number", 1)]).to_list(2000),
        "faculty": [
            {"id": row["id"], "name": row.get("full_name", ""),
             "faculty_id": (row.get("faculty_profile") or {}).get("faculty_id"),
             "active": faculty_is_active(row)}
            for row in faculties
        ],
        "allocations": [
            {
                "id": row["allocation"]["id"],
                "programme_id": row["allocation"]["programme_id"],
                "programme_name": row["programme"]["name"],
                "academic_year_id": row["allocation"]["academic_year_id"],
                "academic_year_name": row["academic_year"]["name"],
                "batch_id": row["allocation"]["batch_id"],
                "batch_name": row["batch"]["name"],
                "batch_code": row["batch"]["code"],
                "semester_id": row["allocation"]["semester_id"],
                "semester_number": row["semester"]["number"],
                "subject_id": row["subject"]["id"],
                "subject_name": row["subject"]["name"],
                "subject_code": row["subject"]["code"],
            }
            for row in contexts
        ],
        "assignment_statuses": sorted(ASSIGNMENT_STATUSES),
    }


@router.get("/coverage")
async def coverage(programme_id: str | None = None, academic_year_id: str | None = None,
                   batch_id: str | None = None, semester_id: str | None = None,
                   user=Depends(require_roles("super_admin"))):
    filters = {
        "programme_id": programme_id, "academic_year_id": academic_year_id,
        "batch_id": batch_id, "semester_id": semester_id,
    }
    rows, contexts = await assignment_rows(filters)
    contexts = filter_contexts(contexts, filters)
    summary, allocations = current_coverage(rows, contexts)
    total_faculty = await db.users.count_documents({"role": "faculty"})
    active_faculty = await db.users.find({"role": "faculty"}, {
        "_id": 0, "id": 1, "status": 1, "is_active": 1,
    }).to_list(10000)
    summary["total_faculty"] = total_faculty
    summary["active_faculty"] = sum(faculty_is_active(row) for row in active_faculty)
    return {"summary": summary, "allocations": allocations}


@router.get("")
async def list_assignments(search: str | None = None, programme_id: str | None = None,
                           academic_year_id: str | None = None, batch_id: str | None = None,
                           semester_id: str | None = None, allocation_id: str | None = None,
                           faculty_id: str | None = None, status_filter: str | None = None,
                           page: int = Query(1, ge=1), page_size: int = Query(20, ge=1, le=100),
                           user=Depends(require_roles("super_admin"))):
    if status_filter and status_filter not in (ASSIGNMENT_STATUSES | {"inactive"}):
        fail(422, "VALIDATION", "Select a valid assignment status filter.")
    filters = {
        "search": search, "programme_id": programme_id, "academic_year_id": academic_year_id,
        "batch_id": batch_id, "semester_id": semester_id, "allocation_id": allocation_id,
        "faculty_id": faculty_id, "status_filter": status_filter,
    }
    rows, _ = await assignment_rows(filters)
    total = len(rows)
    return {"assignments": rows[(page - 1) * page_size:page * page_size],
            "pagination": {"page": page, "page_size": page_size, "total": total,
                           "pages": max(1, (total + page_size - 1) // page_size)}}


@router.get("/{assignment_id}/history")
async def assignment_history(assignment_id: str, user=Depends(require_roles("super_admin"))):
    faculty, profile, assignments, index = await locate_assignment(assignment_id)
    assignment = assignments[index]
    return {"assignment_id": assignment_id, "history": assignment.get("history", []),
            "faculty_id": faculty["id"]}


@router.get("/{assignment_id}")
async def assignment_detail(assignment_id: str, user=Depends(require_roles("super_admin"))):
    rows, _ = await assignment_rows(include_history=True)
    assignment = next((row for row in rows if row["id"] == assignment_id), None)
    if not assignment:
        fail(404, "NOT_FOUND", "Faculty assignment not found.")
    return {"assignment": assignment}


@router.post("", status_code=201)
async def create_assignment(payload: AssignmentPayload, user=Depends(require_roles("super_admin"))):
    faculty, context = await valid_payload(payload)
    await reject_duplicate(faculty["id"], context["allocation"]["id"])
    profile = faculty.get("faculty_profile") or {}
    assignments = profile.get("assignments") or profile.get("assigned_subjects") or []
    record = assignment_record(payload, faculty, context, user["id"])
    record["history"] = [event("created", user["id"], after={
        "faculty_id": faculty["id"], "allocation_id": context["allocation"]["id"],
        "status": "active",
    })]
    assignments.append(record)
    await save_assignments(faculty, profile, assignments)
    return {"assignment": record}


@router.put("/{assignment_id}")
async def update_assignment(assignment_id: str, payload: AssignmentPayload,
                            user=Depends(require_roles("super_admin"))):
    faculty, context = await valid_payload(payload)
    await reject_duplicate(payload.faculty_id, context["allocation"]["id"], assignment_id)
    old_faculty, old_profile, old_assignments, index = await locate_assignment(assignment_id)
    previous = old_assignments[index]
    if previous.get("status", "active") != "active":
        fail(409, "INVALID_TRANSITION", "Only active assignments can be changed.")
    record = assignment_record(payload, faculty, context, user["id"], previous)
    record["history"] = [*previous.get("history", []), event("updated", user["id"],
        before={
            "faculty_id": old_faculty["id"],
            "allocation_id": previous.get("allocation_id"),
            "status": previous.get("status", "active"),
        },
        after={"faculty_id": faculty["id"], "allocation_id": context["allocation"]["id"],
               "status": "active"},
    )]
    if old_faculty["id"] == faculty["id"]:
        old_assignments[index] = record
        await save_assignments(old_faculty, old_profile, old_assignments)
    else:
        old_assignments[index] = {
            **previous, "status": "completed", "updated_at": now_iso(),
            "history": [*previous.get("history", []), event("reassigned", user["id"],
                before={"faculty_id": old_faculty["id"],
                        "allocation_id": previous.get("allocation_id"), "status": "active"},
                after={"faculty_id": faculty["id"], "allocation_id": context["allocation"]["id"],
                       "status": "active"})],
        }
        await save_assignments(old_faculty, old_profile, old_assignments)
        new_profile = faculty.get("faculty_profile") or {}
        new_assignments = new_profile.get("assignments") or new_profile.get("assigned_subjects") or []
        record["id"] = str(uuid.uuid4())
        record["previous_assignment_id"] = assignment_id
        record["created_at"] = now_iso()
        record["created_by"] = user["id"]
        record["history"] = [*previous.get("history", []), event("reassigned", user["id"],
            before={"faculty_id": old_faculty["id"],
                    "allocation_id": previous.get("allocation_id"), "status": "active"},
            after={"faculty_id": faculty["id"], "allocation_id": context["allocation"]["id"],
                   "status": "active"})]
        new_assignments.append(record)
        await save_assignments(faculty, new_profile, new_assignments)
    return {"assignment": record}


@router.patch("/{assignment_id}/status")
async def update_assignment_status(assignment_id: str, payload: AssignmentStatusPayload,
                                   user=Depends(require_roles("super_admin"))):
    if payload.status not in ASSIGNMENT_STATUSES:
        fail(422, "VALIDATION", "Select a valid assignment status.")
    faculty, profile, assignments, index = await locate_assignment(assignment_id)
    existing = assignments[index]
    current = existing.get("status", "active")
    transitions = {"active": {"completed", "cancelled"}}
    if payload.status not in transitions.get(current, set()):
        fail(409, "INVALID_TRANSITION", f"Cannot change an {current} assignment to {payload.status}.")
    before = {"status": current}
    after = {"status": payload.status}
    updated = {
        **existing, "status": payload.status, "updated_at": now_iso(),
        "history": [*existing.get("history", []),
                    event(payload.status, user["id"], before=before, after=after)],
    }
    assignments[index] = updated
    await save_assignments(faculty, profile, assignments)
    return {"assignment": updated}

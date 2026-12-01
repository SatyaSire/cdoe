"""Lecture scheduling, delivery, history, and coverage APIs."""
import uuid
from contextlib import asynccontextmanager
from datetime import date, datetime, timezone
from typing import Literal
from urllib.parse import urlparse

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from pymongo.errors import DuplicateKeyError, OperationFailure

from auth_core import get_current_user, require_roles
from db import client, db
from faculty_assignment_service import (
    active_offerings, assignment_rows, current_coverage, faculty_is_active,
)
from lecture_service import (
    LECTURE_STATUSES, conflict_messages, coverage_summary, date_is_current_or_future,
    minutes_since_midnight, occurrence_matches, valid_time_range,
)

router = APIRouter(prefix="/lectures", tags=["Lecture scheduling"])
TIME_PATTERN = r"^(?:[01]\d|2[0-3]):[0-5]\d$"


class SchedulePayload(BaseModel):
    allocation_id: str
    assignment_id: str
    scheduled_date: date
    start_time: str = Field(pattern=TIME_PATTERN)
    end_time: str = Field(pattern=TIME_PATTERN)
    delivery_mode: Literal["in_person", "online"]
    venue: str = ""
    meeting_url: str = ""
    title: str
    description: str = ""


class DeliveryPayload(BaseModel):
    actual_date: date
    actual_start_time: str = Field(pattern=TIME_PATTERN)
    actual_end_time: str = Field(pattern=TIME_PATTERN)
    delivered_by_faculty_id: str | None = None
    delivery_mode: Literal["in_person", "online"] | None = None
    venue: str = ""
    meeting_url: str = ""
    syllabus_id: str | None = None
    topic_ids: list[str] = Field(default_factory=list)
    notes: str = ""


def fail(status, code, message, errors=None):
    detail = {"code": code, "message": message}
    if errors:
        detail["errors"] = errors
    raise HTTPException(status_code=status, detail=detail)


@asynccontextmanager
async def write_transaction():
    try:
        async with await client.start_session() as session:
            async with session.start_transaction():
                await db.lecture_schedule_guards.update_one(
                    {"_id": "schedule-write-guard"}, {"$inc": {"revision": 1}},
                    upsert=True, session=session)
                yield session
    except DuplicateKeyError:
        fail(409, "SCHEDULE_CHANGED",
             "Another schedule operation completed at the same time. Reload and retry.")
    except OperationFailure as exc:
        if exc.code == 20:
            fail(503, "TRANSACTIONS_REQUIRED",
                 "Lecture scheduling requires MongoDB transactions. Configure MongoDB as a replica set or mongos.")
        if exc.has_error_label("TransientTransactionError"):
            fail(409, "SCHEDULE_CHANGED",
                 "Another schedule changed at the same time. Reload the schedule and retry.")
        raise


def schedule_event(action, actor_id, before=None, after=None):
    return {
        "action": action, "actor_id": actor_id,
        "at": datetime.now(timezone.utc).isoformat(),
        "before": before, "after": after,
    }


def schedule_snapshot(row):
    keys = (
        "scheduled_date", "start_time", "end_time", "duration_minutes",
        "faculty_id", "faculty_name", "faculty_reference", "assignment_id",
        "allocation_id", "subject_id", "subject_name", "subject_code",
        "programme_id", "programme_code", "programme_name", "academic_year_id", "academic_year_name",
        "batch_id", "batch_name", "batch_code", "semester_id", "semester_number",
        "delivery_mode", "venue", "meeting_url", "title", "description",
    )
    return {key: row.get(key) for key in keys}


def date_in_assignment(assignment, target_date):
    try:
        start = date.fromisoformat(assignment.get("start_date") or assignment.get("assignment_date") or "0001-01-01")
        end = date.fromisoformat(assignment["end_date"]) if assignment.get("end_date") else None
    except (TypeError, ValueError):
        return False
    return start <= target_date and (end is None or target_date <= end)


async def valid_offering(allocation_id, session):
    allocation = await db.subject_allocations.find_one(
        {"id": allocation_id, "status": "active"}, {"_id": 0}, session=session)
    if not allocation:
        fail(422, "VALIDATION", "Select an active subject allocation.")
    programme_id = allocation.get("programme_id")
    checks = [
        ("programmes", {"id": programme_id, "status": {"$ne": "archived"}}),
        ("academic_years", {
            "id": allocation.get("academic_year_id"), "programme_id": programme_id,
            "status": {"$ne": "archived"},
        }),
        ("batches", {
            "id": allocation.get("batch_id"), "programme_id": programme_id,
            "academic_year_id": allocation.get("academic_year_id"),
            "status": {"$ne": "archived"},
        }),
        ("semesters", {
            "id": allocation.get("semester_id"), "programme_id": programme_id,
            "batch_id": allocation.get("batch_id"), "status": {"$ne": "archived"},
        }),
        ("subjects", {
            "id": allocation.get("subject_id"), "programme_id": programme_id,
            "status": {"$ne": "archived"},
        }),
    ]
    records = {}
    collection_names = {name: name for name, _ in checks}
    for collection, query in checks:
        records[collection] = await db[collection_names[collection]].find_one(
            query, {"_id": 0}, session=session)
        if not records[collection]:
            fail(422, "VALIDATION",
                 f"The allocation references a missing, archived, or unrelated {collection[:-1].replace('_', ' ')}.")
    return allocation, records


async def valid_assignment(assignment_id, allocation, target_date, session):
    faculty_rows = await db.users.find({"role": "faculty"}, {"_id": 0}, session=session).to_list(10000)
    for faculty in faculty_rows:
        if not faculty_is_active(faculty):
            continue
        profile = faculty.get("faculty_profile") or {}
        assignments = profile.get("assignments") or profile.get("assigned_subjects") or []
        assignment = next((row for row in assignments if row.get("id") == assignment_id), None)
        if not assignment:
            continue
        if assignment.get("status", "active") != "active":
            fail(422, "INELIGIBLE_ASSIGNMENT", "The selected faculty assignment is no longer active.")
        if assignment.get("allocation_id") != allocation["id"]:
            fail(422, "INVALID_ASSIGNMENT", "The faculty assignment does not match the selected subject allocation.")
        if not date_in_assignment(assignment, target_date):
            fail(422, "INELIGIBLE_ASSIGNMENT",
                 "The lecture date falls outside the faculty assignment's effective dates.")
        return faculty, assignment
    fail(422, "INELIGIBLE_ASSIGNMENT",
         "Select an active faculty assignment for this subject offering.")


def validate_payload(payload):
    errors = {}
    if not valid_time_range(payload.start_time, payload.end_time):
        errors["end_time"] = "End time must be later than start time."
    if not payload.title.strip():
        errors["title"] = "Lecture title is required."
    if payload.delivery_mode == "in_person" and not payload.venue.strip():
        errors["venue"] = "Enter a venue for an in-person lecture."
    if payload.delivery_mode == "online":
        parsed = urlparse(payload.meeting_url.strip())
        if parsed.scheme != "https" or not parsed.netloc:
            errors["meeting_url"] = "Enter a valid HTTPS meeting URL for an online lecture."
    if errors:
        fail(422, "VALIDATION", "Correct the lecture schedule fields.", errors)
    if not date_is_current_or_future(payload.scheduled_date):
        fail(422, "VALIDATION", "A lecture cannot be scheduled in the past.",
             {"scheduled_date": "Select today or a future date."})


async def build_candidate(payload, session):
    validate_payload(payload)
    allocation, refs = await valid_offering(payload.allocation_id, session)
    faculty, assignment = await valid_assignment(
        payload.assignment_id, allocation, payload.scheduled_date, session)
    duration = minutes_since_midnight(payload.end_time) - minutes_since_midnight(payload.start_time)
    return {
        "programme_id": allocation["programme_id"],
        "programme_name": refs["programmes"].get("short_name") or refs["programmes"]["name"],
        "academic_year_id": allocation["academic_year_id"],
        "academic_year_name": refs["academic_years"]["name"],
        "batch_id": allocation["batch_id"],
        "batch_name": refs["batches"].get("name") or refs["batches"]["code"],
        "batch_code": refs["batches"]["code"],
        "semester_id": allocation["semester_id"],
        "semester_number": refs["semesters"]["number"],
        "allocation_id": allocation["id"],
        "subject_id": allocation["subject_id"],
        "subject_name": refs["subjects"]["name"],
        "subject_code": refs["subjects"]["code"],
        "programme_code": refs["programmes"]["code"],
        "assignment_id": assignment["id"],
        "faculty_id": faculty["id"],
        "faculty_name": faculty.get("full_name", "Unknown faculty"),
        "faculty_reference": (faculty.get("faculty_profile") or {}).get("faculty_id"),
        "scheduled_date": payload.scheduled_date.isoformat(),
        "start_time": payload.start_time,
        "end_time": payload.end_time,
        "duration_minutes": duration,
        "delivery_mode": payload.delivery_mode,
        "venue": payload.venue.strip() if payload.delivery_mode == "in_person" else "",
        "meeting_url": payload.meeting_url.strip() if payload.delivery_mode == "online" else "",
        "title": " ".join(payload.title.split()),
        "description": " ".join(payload.description.split()),
        "status": "scheduled",
    }


async def conflicts_for(candidate, session, exclude_id=None):
    rows = await db.lecture_schedules.find({
        "scheduled_date": candidate["scheduled_date"],
        "status": "scheduled",
        "$or": [
            {"faculty_id": candidate["faculty_id"]},
            {"batch_id": candidate["batch_id"]},
        ],
    }, {"_id": 0}, session=session).to_list(None)
    conflicts = conflict_messages(candidate, rows, exclude_id)
    if conflicts:
        fail(409, "SCHEDULE_CONFLICT", "The lecture overlaps an existing schedule.",
             {"conflicts": conflicts})
    return conflicts


async def schedule_or_404(lecture_id, session=None):
    row = await db.lecture_schedules.find_one(
        {"id": lecture_id}, {"_id": 0}, session=session)
    if not row:
        fail(404, "NOT_FOUND", "Lecture schedule not found.")
    return row


def can_read_schedule(row, user):
    role = user.get("active_role")
    if role == "super_admin":
        return True
    if role == "faculty":
        return row.get("faculty_id") == user.get("id")
    if role == "student" and user.get("status") == "approved":
        if row.get("status") == "cancelled":
            return False
        academic = user.get("academic") or {}
        enrollment = academic.get("enrollment") or {}
        codes = {entry.get("code") for entry in enrollment.get("enrolled_subjects", [])}
        return (
            row.get("programme_code") == academic.get("programme")
            and row.get("batch_code") == academic.get("batch")
            and row.get("semester_number") == academic.get("semester")
            and row.get("subject_code") in codes
        )
    return False


def public_schedule(row, role):
    result = {key: value for key, value in row.items() if key != "_id"}
    result.pop("demo_seed", None)
    if role != "super_admin":
        result.pop("history", None)
        result.pop("created_by", None)
        result.pop("assignment_id", None)
        result.pop("faculty_reference", None)
    return result


def topic_labels(syllabus, requested_ids):
    labels = {}
    def walk(nodes, ancestors=()):
        for node in nodes:
            if node.get("status", "active") != "active":
                continue
            path = (*ancestors, node.get("title", ""))
            if node.get("id"):
                labels[node["id"]] = {
                    "id": node["id"], "title": node.get("title", ""),
                    "path": " › ".join(value for value in path if value),
                }
            for key in ("chapters", "topics", "subtopics"):
                walk(node.get(key, []), path)
    walk(syllabus.get("units", []))
    if any(topic_id not in labels for topic_id in requested_ids):
        fail(422, "VALIDATION",
             "Every covered topic must belong to an active node in the selected published syllabus.",
             {"topic_ids": "One or more selected topics are invalid or archived."})
    return [labels[topic_id] for topic_id in requested_ids]


def flatten_active_nodes(nodes):
    output = []
    for node in nodes:
        if node.get("status", "active") != "active":
            continue
        output.append(node)
        for key in ("chapters", "topics", "subtopics"):
            output.extend(flatten_active_nodes(node.get(key, [])))
    return output


@router.get("/meta")
async def meta(user=Depends(get_current_user)):
    role = user.get("active_role")
    if role not in {"super_admin", "faculty"}:
        fail(403, "ACCESS_DENIED", "Lecture metadata is not available for this role.")
    allocations = await db.subject_allocations.find(
        {"status": "active"}, {"_id": 0}).sort(
            [("programme_id", 1), ("academic_year_id", 1), ("batch_id", 1),
             ("semester_id", 1), ("subject_id", 1)]).to_list(5000)
    choices = []
    for allocation in allocations:
        joins = {}
        for name, collection, query in (
            ("programme", "programmes", {"id": allocation.get("programme_id"), "status": {"$ne": "archived"}}),
            ("academic_year", "academic_years", {"id": allocation.get("academic_year_id"),
                               "programme_id": allocation.get("programme_id"),
                               "status": {"$ne": "archived"}}),
            ("batch", "batches", {"id": allocation.get("batch_id"), "programme_id": allocation.get("programme_id"),
                       "academic_year_id": allocation.get("academic_year_id"),
                       "status": {"$ne": "archived"}}),
            ("semester", "semesters", {"id": allocation.get("semester_id"), "programme_id": allocation.get("programme_id"),
                          "batch_id": allocation.get("batch_id"), "status": {"$ne": "archived"}}),
            ("subject", "subjects", {"id": allocation.get("subject_id"), "programme_id": allocation.get("programme_id"),
                         "status": {"$ne": "archived"}}),
        ):
            joins[name] = await db[collection].find_one(query, {"_id": 0})
        if not all(joins.values()):
            continue
        choices.append({
            "allocation_id": allocation["id"],
            "programme_id": allocation["programme_id"], "programme_name": joins["programme"]["name"],
            "academic_year_id": allocation["academic_year_id"],
            "academic_year_name": joins["academic_year"]["name"],
            "batch_id": allocation["batch_id"], "batch_name": joins["batch"].get("name") or joins["batch"]["code"],
            "batch_code": joins["batch"]["code"],
            "semester_id": allocation["semester_id"], "semester_number": joins["semester"]["number"],
            "subject_id": allocation["subject_id"], "subject_name": joins["subject"]["name"],
            "subject_code": joins["subject"]["code"],
        })
    assignments = await db.users.find({"role": "faculty"}, {"_id": 0}).sort("full_name", 1).to_list(10000)
    assignment_choices = []
    for faculty in assignments:
        if role == "faculty" and faculty.get("id") != user.get("id"):
            continue
        if not faculty_is_active(faculty):
            continue
        profile = faculty.get("faculty_profile") or {}
        for assignment in profile.get("assignments") or profile.get("assigned_subjects") or []:
            if assignment.get("status", "active") != "active" or not assignment.get("allocation_id"):
                continue
            allocation_choice = next((row for row in choices
                                      if row["allocation_id"] == assignment["allocation_id"]), None)
            if allocation_choice:
                assignment_choices.append({
                    "id": assignment.get("id"), "faculty_id": faculty["id"],
                    "faculty_name": faculty.get("full_name", ""),
                    **allocation_choice,
                })
    return {"allocations": choices, "assignments": assignment_choices}


@router.get("/coverage")
async def coverage(
        programme_id: str | None = None, academic_year_id: str | None = None,
        batch_id: str | None = None, semester_id: str | None = None,
        allocation_id: str | None = None, subject_id: str | None = None,
        faculty_id: str | None = None, search: str | None = None,
        status_filter: str | None = None, date_from: date | None = None,
        date_to: date | None = None,
        user=Depends(require_roles("super_admin"))):
    if status_filter and status_filter not in LECTURE_STATUSES:
        fail(422, "VALIDATION", "Select a valid lecture status.")
    if date_from and date_to and date_to < date_from:
        fail(422, "VALIDATION", "The end of the date range must be on or after its start.")
    rows = await db.lecture_schedules.find({}, {"_id": 0}).to_list(10000)
    filtered = [row for row in rows if occurrence_matches(row, {
        "programme_id": programme_id, "academic_year_id": academic_year_id,
        "batch_id": batch_id, "semester_id": semester_id, "allocation_id": allocation_id,
        "subject_id": subject_id,
        "faculty_id": faculty_id, "status": status_filter, "date_from": date_from, "date_to": date_to,
        "search": search,
    })]
    contexts = await active_offerings()
    contexts = [context for context in contexts if all(
        context["allocation"].get(key) == value for key, value in {
            "programme_id": programme_id, "academic_year_id": academic_year_id,
            "batch_id": batch_id, "semester_id": semester_id, "allocation_id": allocation_id,
            "subject_id": subject_id,
        }.items() if value)]
    academic_filters = {
        key: value for key, value in {
            "programme_id": programme_id, "academic_year_id": academic_year_id,
            "batch_id": batch_id, "semester_id": semester_id,
        }.items() if value
    }
    assigned, _ = await assignment_rows(academic_filters)
    assignment_coverage, allocation_coverage = current_coverage(assigned, contexts)
    schedule_ids = [row["id"] for row in filtered]
    deliveries = await db.lecture_deliveries.find(
        {"schedule_id": {"$in": schedule_ids}}, {"_id": 0}).to_list(10000) if schedule_ids else []
    return {
        "summary": coverage_summary(filtered, deliveries),
        "offering_coverage": {
            "summary": assignment_coverage, "allocations": allocation_coverage,
        },
    }


@router.post("/conflicts")
async def check_conflicts(payload: SchedulePayload, user=Depends(require_roles("super_admin"))):
    async with await client.start_session() as session:
        candidate = await build_candidate(payload, session)
        rows = await db.lecture_schedules.find({
            "scheduled_date": candidate["scheduled_date"], "status": "scheduled",
            "$or": [{"faculty_id": candidate["faculty_id"]}, {"batch_id": candidate["batch_id"]}],
        }, {"_id": 0}, session=session).to_list(None)
        conflicts = conflict_messages(candidate, rows)
    return {"conflicts": conflicts, "available": not conflicts}


@router.get("")
async def list_lectures(
        search: str | None = None, programme_id: str | None = None,
        academic_year_id: str | None = None, batch_id: str | None = None,
        semester_id: str | None = None, allocation_id: str | None = None,
        subject_id: str | None = None, faculty_id: str | None = None,
        status_filter: str | None = None, date_from: date | None = None,
        date_to: date | None = None, page: int = Query(1, ge=1),
        page_size: int = Query(20, ge=1, le=100),
        user=Depends(get_current_user)):
    role = user.get("active_role")
    if role not in {"super_admin", "faculty", "student"}:
        fail(403, "ACCESS_DENIED", "Lecture schedules are not available for this role.")
    if role == "student" and user.get("status") != "approved":
        fail(403, "NOT_APPROVED", "Approved student access is required.")
    if status_filter and status_filter not in LECTURE_STATUSES:
        fail(422, "VALIDATION", "Select a valid lecture status.")
    if date_from and date_to and date_to < date_from:
        fail(422, "VALIDATION", "The end of the date range must be on or after its start.")
    filters = {
        "search": search, "programme_id": programme_id, "academic_year_id": academic_year_id,
        "batch_id": batch_id, "semester_id": semester_id, "allocation_id": allocation_id,
        "subject_id": subject_id, "faculty_id": faculty_id, "status": status_filter,
        "date_from": date_from, "date_to": date_to,
    }
    rows = await db.lecture_schedules.find({}, {"_id": 0}).sort(
        [("scheduled_date", 1), ("start_time", 1)]).to_list(10000)
    rows = [row for row in rows if occurrence_matches(row, filters) and can_read_schedule(row, user)]
    if role == "student":
        rows = [row for row in rows if row.get("status") != "cancelled"]
    total = len(rows)
    page_rows = rows[(page - 1) * page_size:page * page_size]
    return {
        "lectures": [public_schedule(row, role) for row in page_rows],
        "pagination": {"page": page, "page_size": page_size, "total": total,
                       "pages": max(1, (total + page_size - 1) // page_size)},
    }


@router.post("", status_code=201)
async def create_lecture(payload: SchedulePayload, user=Depends(require_roles("super_admin"))):
    async with write_transaction() as session:
        candidate = await build_candidate(payload, session)
        await conflicts_for(candidate, session)
        now = datetime.now(timezone.utc).isoformat()
        candidate.update({
            "id": str(uuid.uuid4()), "created_by": user["id"],
            "created_at": now, "updated_at": now,
            "history": [schedule_event(
                "scheduled", user["id"], after=schedule_snapshot(candidate))],
        })
        await db.lecture_schedules.insert_one(candidate, session=session)
    return {"lecture": candidate}


@router.get("/{lecture_id}/syllabus-options")
async def syllabus_options(lecture_id: str, user=Depends(get_current_user)):
    schedule = await schedule_or_404(lecture_id)
    if not can_read_schedule(schedule, user):
        fail(403, "ACCESS_DENIED", "You cannot view this lecture.")
    if user.get("active_role") == "student":
        fail(403, "ACCESS_DENIED", "Syllabus options are not available to students.")
    rows = await db.syllabuses.find({
        "allocation_id": schedule["allocation_id"], "status": "published",
    }, {"_id": 0}).sort("version", -1).to_list(100)
    result = []
    for row in rows:
        nodes = flatten_active_nodes(row.get("units", []))
        result.append({
            "id": row["id"], "version": row["version"], "title": row["title"],
            "topics": topic_labels(row, [node["id"] for node in nodes if node.get("id")]),
        })
    return {"syllabuses": result}


@router.get("/{lecture_id}/history")
async def lecture_history(lecture_id: str, user=Depends(get_current_user)):
    schedule = await schedule_or_404(lecture_id)
    if not can_read_schedule(schedule, user):
        fail(403, "ACCESS_DENIED", "You cannot view this lecture.")
    delivery = await db.lecture_deliveries.find_one(
        {"schedule_id": lecture_id}, {"_id": 0})
    result = {"lecture_id": lecture_id, "history": schedule.get("history", []), "delivery": delivery}
    if user.get("active_role") != "super_admin":
        result["history"] = []
        if result["delivery"]:
            result["delivery"].pop("recorded_by", None)
            result["delivery"].pop("notes", None)
    return result


@router.get("/{lecture_id}")
async def lecture_detail(lecture_id: str, user=Depends(get_current_user)):
    row = await schedule_or_404(lecture_id)
    if not can_read_schedule(row, user):
        fail(403, "ACCESS_DENIED", "You cannot view this lecture.")
    delivery = await db.lecture_deliveries.find_one({"schedule_id": lecture_id}, {"_id": 0})
    if delivery and user.get("active_role") != "super_admin":
        delivery.pop("recorded_by", None)
        delivery.pop("notes", None)
    return {"lecture": public_schedule(row, user.get("active_role")), "delivery": delivery}


@router.put("/{lecture_id}")
async def update_lecture(lecture_id: str, payload: SchedulePayload,
                         user=Depends(require_roles("super_admin"))):
    async with write_transaction() as session:
        previous = await schedule_or_404(lecture_id, session)
        if previous["status"] != "scheduled":
            fail(409, "INVALID_TRANSITION", "Only scheduled lectures can be changed.")
        candidate = await build_candidate(payload, session)
        await conflicts_for(candidate, session, lecture_id)
        previous_snapshot = schedule_snapshot(previous)
        next_snapshot = schedule_snapshot(candidate)
        action = "rescheduled" if any(
            previous_snapshot[key] != next_snapshot[key] for key in (
                "scheduled_date", "start_time", "end_time", "faculty_id", "allocation_id",
            )) else "updated"
        updated = {
            **candidate, "id": lecture_id, "created_by": previous.get("created_by"),
            "created_at": previous.get("created_at"), "updated_at": datetime.now(timezone.utc).isoformat(),
            "history": [*previous.get("history", []), schedule_event(
                action, user["id"], before=previous_snapshot, after=next_snapshot)],
        }
        result = await db.lecture_schedules.update_one(
            {"id": lecture_id, "status": "scheduled", "updated_at": previous.get("updated_at")},
            {"$set": {key: value for key, value in updated.items() if key != "_id"}},
            session=session)
        if not result.matched_count:
            fail(409, "SCHEDULE_CHANGED", "This lecture changed while you were editing. Reload before saving.")
    return {"lecture": updated}


@router.patch("/{lecture_id}/cancel")
async def cancel_lecture(lecture_id: str, user=Depends(require_roles("super_admin"))):
    async with write_transaction() as session:
        row = await schedule_or_404(lecture_id, session)
        if row["status"] != "scheduled":
            fail(409, "INVALID_TRANSITION", "Only scheduled lectures can be cancelled.")
        now = datetime.now(timezone.utc).isoformat()
        updated = {
            **row, "status": "cancelled", "updated_at": now,
            "history": [*row.get("history", []), schedule_event(
                "cancelled", user["id"], before={"status": "scheduled"},
                after={"status": "cancelled"})],
        }
        result = await db.lecture_schedules.update_one(
            {"id": lecture_id, "status": "scheduled", "updated_at": row.get("updated_at")},
            {"$set": {"status": "cancelled", "updated_at": now, "history": updated["history"]}},
            session=session)
        if not result.matched_count:
            fail(409, "SCHEDULE_CHANGED", "This lecture changed before cancellation.")
    return {"lecture": updated}


@router.patch("/{lecture_id}/restore")
async def restore_lecture(lecture_id: str, user=Depends(require_roles("super_admin"))):
    async with write_transaction() as session:
        row = await schedule_or_404(lecture_id, session)
        if row["status"] != "cancelled":
            fail(409, "INVALID_TRANSITION", "Only cancelled lectures can be restored.")
        if date.fromisoformat(row["scheduled_date"]) < date.today():
            fail(409, "INVALID_TRANSITION", "A cancelled lecture in the past cannot be restored.")
        allocation, _ = await valid_offering(row["allocation_id"], session)
        await valid_assignment(row["assignment_id"], allocation,
                               date.fromisoformat(row["scheduled_date"]), session)
        await conflicts_for(row, session, lecture_id)
        now = datetime.now(timezone.utc).isoformat()
        history = [*row.get("history", []), schedule_event(
            "restored", user["id"], before={"status": "cancelled"},
            after={"status": "scheduled"})]
        result = await db.lecture_schedules.update_one(
            {"id": lecture_id, "status": "cancelled", "updated_at": row.get("updated_at")},
            {"$set": {"status": "scheduled", "updated_at": now, "history": history}},
            session=session)
        if not result.matched_count:
            fail(409, "SCHEDULE_CHANGED", "This lecture changed before restoration.")
        row.update({"status": "scheduled", "updated_at": now, "history": history})
    return {"lecture": row}


@router.post("/{lecture_id}/complete")
async def complete_lecture(lecture_id: str, payload: DeliveryPayload,
                           user=Depends(get_current_user)):
    role = user.get("active_role")
    if role not in {"super_admin", "faculty"}:
        fail(403, "ACCESS_DENIED", "Only Super Admin or assigned faculty can record delivery.")
    if not valid_time_range(payload.actual_start_time, payload.actual_end_time):
        fail(422, "VALIDATION", "Actual end time must be later than actual start time.",
             {"actual_end_time": "Enter a valid actual delivery time range."})
    if payload.actual_date > date.today():
        fail(422, "VALIDATION", "Actual delivery cannot be recorded for a future date.")
    async with write_transaction() as session:
        schedule = await schedule_or_404(lecture_id, session)
        if not can_read_schedule(schedule, user):
            fail(403, "ACCESS_DENIED", "You cannot record delivery for this lecture.")
        if schedule["status"] != "scheduled":
            fail(409, "INVALID_TRANSITION", "Only scheduled lectures can be marked completed.")
        existing = await db.lecture_deliveries.find_one(
            {"schedule_id": lecture_id}, {"_id": 0}, session=session)
        if existing:
            fail(409, "DELIVERY_EXISTS", "A delivery record already exists for this lecture.")
        faculty_id = payload.delivered_by_faculty_id or schedule["faculty_id"]
        if role == "faculty" and faculty_id != user.get("id"):
            fail(403, "ACCESS_DENIED", "Faculty can only record a lecture they delivered.")
        allocation, _ = await valid_offering(schedule["allocation_id"], session)
        faculty_rows = await db.users.find({"role": "faculty"}, {"_id": 0}, session=session).to_list(10000)
        delivering_faculty = next((row for row in faculty_rows if row["id"] == faculty_id), None)
        if not delivering_faculty or not faculty_is_active(delivering_faculty):
            fail(422, "VALIDATION", "Select an active faculty member who delivered the lecture.")
        profile = delivering_faculty.get("faculty_profile") or {}
        assignments = profile.get("assignments") or profile.get("assigned_subjects") or []
        eligible = next((
            row for row in assignments
            if row.get("status", "active") == "active"
            and row.get("allocation_id") == allocation["id"]
            and date_in_assignment(row, payload.actual_date)
        ), None)
        if not eligible:
            fail(422, "VALIDATION",
                 "The delivering faculty member needs an active assignment for this offering on the delivery date.")
        topic_refs = []
        if payload.syllabus_id:
            syllabus = await db.syllabuses.find_one({
                "id": payload.syllabus_id, "allocation_id": allocation["id"], "status": "published",
            }, {"_id": 0}, session=session)
            if not syllabus:
                fail(422, "VALIDATION",
                     "Select a published syllabus version for this subject allocation.")
            topics = topic_labels(syllabus, list(dict.fromkeys(payload.topic_ids)))
            topic_refs = [{
                "syllabus_id": syllabus["id"], "version": syllabus["version"],
                "title": syllabus["title"], "topics": topics,
            }]
        elif payload.topic_ids:
            fail(422, "VALIDATION", "Select a published syllabus before choosing topics.")
        mode = payload.delivery_mode or schedule["delivery_mode"]
        venue = payload.venue.strip() if mode == "in_person" else ""
        meeting_url = payload.meeting_url.strip() if mode == "online" else ""
        if mode == "in_person" and not venue:
            venue = schedule.get("venue", "")
        if mode == "online" and not meeting_url:
            meeting_url = schedule.get("meeting_url", "")
        if mode == "in_person" and not venue:
            fail(422, "VALIDATION", "Enter the actual venue for an in-person lecture.")
        if mode == "online":
            parsed = urlparse(meeting_url)
            if parsed.scheme != "https" or not parsed.netloc:
                fail(422, "VALIDATION", "Enter the actual HTTPS meeting URL.")
        now = datetime.now(timezone.utc).isoformat()
        delivery = {
            "id": str(uuid.uuid4()), "schedule_id": lecture_id,
            "actual_date": payload.actual_date.isoformat(),
            "actual_start_time": payload.actual_start_time,
            "actual_end_time": payload.actual_end_time,
            "duration_minutes": minutes_since_midnight(payload.actual_end_time)
            - minutes_since_midnight(payload.actual_start_time),
            "delivered_by_faculty_id": faculty_id,
            "delivered_by_faculty_name": delivering_faculty.get("full_name", "Unknown faculty"),
            "delivery_mode": mode, "venue": venue, "meeting_url": meeting_url,
            "syllabus_refs": topic_refs, "notes": " ".join(payload.notes.split()),
            "recorded_by": user["id"], "recorded_at": now,
        }
        status_history = [*schedule.get("history", []), schedule_event(
            "completed", user["id"], before={"status": "scheduled"},
            after={"status": "completed", "delivery_id": delivery["id"]})]
        await db.lecture_deliveries.insert_one(delivery, session=session)
        result = await db.lecture_schedules.update_one(
            {"id": lecture_id, "status": "scheduled", "updated_at": schedule.get("updated_at")},
            {"$set": {"status": "completed", "updated_at": now, "history": status_history}},
            session=session)
        if not result.matched_count:
            fail(409, "SCHEDULE_CHANGED", "This lecture changed before delivery was recorded.")
        schedule.update({"status": "completed", "updated_at": now, "history": status_history})
    return {"lecture": schedule, "delivery": delivery}

"""Super Admin CRUD routes for managed academic structures."""
import re
import uuid
from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field

from db import db
from auth_core import require_roles
from academic_service import now_iso, registration_configuration

router = APIRouter(prefix="/admin/academic", tags=["Academic configuration"])

PROGRAMME_STATUSES = {"active", "inactive", "archived"}
LIFECYCLE_STATUSES = {"upcoming", "active", "completed", "archived"}
TRANSITIONS = {
    "upcoming": {"active", "archived"},
    "active": {"completed", "archived"},
    "completed": {"archived"},
    "archived": set(),
}


class ProgrammePayload(BaseModel):
    name: str
    code: str
    short_name: str
    institution: str
    department: str
    description: str = ""
    duration: str
    total_semesters: int = Field(ge=1, le=20)
    total_credits: int | None = Field(None, ge=0)
    status: str = "active"


class AcademicYearPayload(BaseModel):
    name: str
    start_date: str
    end_date: str
    programme_id: str
    status: str = "upcoming"
    is_current: bool = False


class BatchPayload(BaseModel):
    name: str
    code: str
    programme_id: str
    academic_year_id: str
    admission_year: str
    start_date: str
    expected_completion_date: str
    status: str = "upcoming"
    description: str = ""


class SemesterPayload(BaseModel):
    number: int = Field(ge=1, le=20)
    name: str
    programme_id: str
    batch_id: str
    start_date: str
    end_date: str
    status: str = "upcoming"
    is_current: bool = False


class StatusPayload(BaseModel):
    status: str


def clean(value):
    return re.sub(r"\s+", " ", str(value or "").strip())


def validate_dates(start_value: str, end_value: str, end_label="End date"):
    try:
        start, end = date.fromisoformat(start_value), date.fromisoformat(end_value)
    except ValueError:
        return "Enter valid ISO dates."
    if start >= end:
        return f"{end_label} must be after the start date."
    return None


def validation_error(errors):
    raise HTTPException(status_code=422, detail={"code": "VALIDATION", "errors": errors})


def transition_allowed(current, requested, programme=False):
    if current == requested:
        return True
    allowed = ({"active": {"inactive", "archived"}, "inactive": {"active", "archived"},
                "archived": set()} if programme else TRANSITIONS)
    return requested in allowed.get(current, set())


async def programme_or_404(programme_id):
    row = await db.programmes.find_one({"id": programme_id}, {"_id": 0})
    if not row:
        raise HTTPException(status_code=404, detail={"code": "NOT_FOUND", "message": "Programme not found."})
    return row


async def list_rows(collection, search, status_filter, page, page_size, search_fields):
    query = {}
    if search and search.strip():
        term = re.escape(search.strip())
        query["$or"] = [{field: {"$regex": term, "$options": "i"}} for field in search_fields]
    if status_filter:
        query["status"] = status_filter
    total = await db[collection].count_documents(query)
    rows = await db[collection].find(query, {"_id": 0}).sort(
        "created_at", -1).skip((page - 1) * page_size).limit(page_size).to_list(page_size)
    return rows, {"page": page, "page_size": page_size, "total": total,
                  "pages": max(1, (total + page_size - 1) // page_size)}


async def with_relations(kind, rows):
    for row in rows:
        if kind == "programmes":
            row["academic_year_count"] = await db.academic_years.count_documents({"programme_id": row["id"]})
            row["batch_count"] = await db.batches.count_documents({"programme_id": row["id"]})
            row["semester_count"] = await db.semesters.count_documents({"programme_id": row["id"]})
        elif kind == "academic_years":
            programme = await db.programmes.find_one({"id": row["programme_id"]}, {"_id": 0, "name": 1, "code": 1})
            row["programme"] = programme
            row["batch_count"] = await db.batches.count_documents({"academic_year_id": row["id"]})
        elif kind == "batches":
            row["programme"] = await db.programmes.find_one({"id": row["programme_id"]}, {"_id": 0, "name": 1, "code": 1})
            row["academic_year"] = await db.academic_years.find_one({"id": row["academic_year_id"]}, {"_id": 0, "name": 1})
            row["semester_count"] = await db.semesters.count_documents({"batch_id": row["id"]})
            row["student_count"] = await db.users.count_documents({"role": "student", "academic.batch": row["code"]})
            row["faculty_count"] = await db.users.count_documents({"role": "faculty", "faculty_profile.assignments.batch": row["code"]})
        elif kind == "semesters":
            row["programme"] = await db.programmes.find_one({"id": row["programme_id"]}, {"_id": 0, "name": 1, "code": 1})
            row["batch"] = await db.batches.find_one({"id": row["batch_id"]}, {"_id": 0, "name": 1, "code": 1})
            row["subject_count"] = await db.subject_allocations.count_documents({
                "programme_id": row["programme_id"], "batch_id": row["batch_id"],
                "semester_id": row["id"], "status": {"$ne": "inactive"},
            })
    return rows


@router.get("/summary")
async def summary(user=Depends(require_roles("super_admin"))):
    return {"summary": {
        "total_programmes": await db.programmes.count_documents({"status": {"$ne": "archived"}}),
        "active_academic_years": await db.academic_years.count_documents({"status": "active"}),
        "total_batches": await db.batches.count_documents({"status": {"$ne": "archived"}}),
        "active_semesters": await db.semesters.count_documents({"status": "active"}),
    }}


@router.get("/meta")
async def meta(user=Depends(require_roles("super_admin"))):
    cfg = await registration_configuration()
    return {**cfg, "programme_statuses": sorted(PROGRAMME_STATUSES),
            "lifecycle_statuses": sorted(LIFECYCLE_STATUSES)}


@router.get("/programmes")
async def programme_list(search: str | None = Query(None), status_filter: str | None = Query(None),
                         page: int = Query(1, ge=1), page_size: int = Query(10, ge=1, le=100),
                         user=Depends(require_roles("super_admin"))):
    rows, pagination = await list_rows("programmes", search, status_filter, page, page_size, ["name", "code", "short_name"])
    return {"programmes": await with_relations("programmes", rows), "pagination": pagination}


@router.post("/programmes", status_code=201)
async def programme_create(payload: ProgrammePayload, user=Depends(require_roles("super_admin"))):
    errors = {}
    code = clean(payload.code).upper()
    for field in ("name", "code", "short_name", "institution", "department", "duration"):
        if not clean(getattr(payload, field)): errors[field] = f"{field.replace('_', ' ').capitalize()} is required."
    if payload.status not in PROGRAMME_STATUSES: errors["status"] = "Select a valid status."
    if await db.programmes.find_one({"code": code}): errors["code"] = "This programme code already exists."
    if errors: validation_error(errors)
    now = now_iso()
    row = {**payload.model_dump(), "id": str(uuid.uuid4()), "code": code,
           "name": clean(payload.name), "created_at": now, "updated_at": now}
    await db.programmes.insert_one(row)
    row.pop("_id", None)
    return {"programme": row}


@router.get("/programmes/{record_id}")
async def programme_detail(record_id: str, user=Depends(require_roles("super_admin"))):
    row = await programme_or_404(record_id)
    return {"programme": (await with_relations("programmes", [row]))[0]}


@router.put("/programmes/{record_id}")
async def programme_update(record_id: str, payload: ProgrammePayload,
                           user=Depends(require_roles("super_admin"))):
    existing = await programme_or_404(record_id)
    code = clean(payload.code).upper()
    errors = {}
    for field in ("name", "code", "short_name", "institution", "department", "duration"):
        if not clean(getattr(payload, field)): errors[field] = f"{field.replace('_', ' ').capitalize()} is required."
    if payload.status not in PROGRAMME_STATUSES: errors["status"] = "Select a valid status."
    elif not transition_allowed(existing["status"], payload.status, programme=True):
        errors["status"] = "That programme status transition is not allowed."
    if await db.programmes.find_one({"code": code, "id": {"$ne": record_id}}): errors["code"] = "This programme code already exists."
    if errors: validation_error(errors)
    update = {**payload.model_dump(), "code": code, "name": clean(payload.name), "updated_at": now_iso()}
    await db.programmes.update_one({"id": record_id}, {"$set": update})
    updated = await programme_or_404(record_id)
    return {"programme": updated}


@router.patch("/programmes/{record_id}/status")
async def programme_status(record_id: str, payload: StatusPayload,
                           user=Depends(require_roles("super_admin"))):
    row = await programme_or_404(record_id)
    allowed = {"active": {"inactive", "archived"}, "inactive": {"active", "archived"}, "archived": set()}
    if payload.status not in allowed.get(row["status"], set()):
        raise HTTPException(status_code=409, detail={"code": "INVALID_TRANSITION", "message": "That programme status transition is not allowed."})
    await db.programmes.update_one({"id": record_id}, {"$set": {"status": payload.status, "updated_at": now_iso()}})
    return {"ok": True, "status": payload.status}


async def validate_year(payload, exclude_id=None):
    errors = {}
    if not clean(payload.name): errors["name"] = "Academic year name is required."
    if payload.status not in LIFECYCLE_STATUSES: errors["status"] = "Select a valid status."
    date_error = validate_dates(payload.start_date, payload.end_date)
    if date_error: errors["end_date"] = date_error
    if not await db.programmes.find_one({"id": payload.programme_id, "status": {"$ne": "archived"}}):
        errors["programme_id"] = "Select an available programme."
    duplicate = {"programme_id": payload.programme_id, "name": clean(payload.name)}
    if exclude_id: duplicate["id"] = {"$ne": exclude_id}
    if await db.academic_years.find_one(duplicate): errors["name"] = "This academic year already exists for the programme."
    overlap = {"programme_id": payload.programme_id, "start_date": {"$lt": payload.end_date},
               "end_date": {"$gt": payload.start_date}, "name": {"$ne": clean(payload.name)}}
    if exclude_id: overlap["id"] = {"$ne": exclude_id}
    if not date_error and await db.academic_years.find_one(overlap):
        errors["start_date"] = "This academic year overlaps another year for the programme."
    if payload.is_current and payload.status != "active":
        errors["is_current"] = "Only an active academic year can be current."
    return errors


@router.get("/academic-years")
async def year_list(search: str | None = Query(None), status_filter: str | None = Query(None),
                    page: int = Query(1, ge=1), page_size: int = Query(10, ge=1, le=100),
                    user=Depends(require_roles("super_admin"))):
    rows, pagination = await list_rows("academic_years", search, status_filter, page, page_size, ["name"])
    return {"academic_years": await with_relations("academic_years", rows), "pagination": pagination}


@router.post("/academic-years", status_code=201)
async def year_create(payload: AcademicYearPayload, user=Depends(require_roles("super_admin"))):
    errors = await validate_year(payload)
    if errors: validation_error(errors)
    now = now_iso()
    row = {**payload.model_dump(), "id": str(uuid.uuid4()), "name": clean(payload.name), "created_at": now, "updated_at": now}
    if payload.is_current:
        await db.academic_years.update_many({"programme_id": payload.programme_id}, {"$set": {"is_current": False, "updated_at": now}})
    await db.academic_years.insert_one(row)
    row.pop("_id", None)
    return {"academic_year": row}


@router.get("/academic-years/{record_id}")
async def year_detail(record_id: str, user=Depends(require_roles("super_admin"))):
    row = await db.academic_years.find_one({"id": record_id}, {"_id": 0})
    if not row: raise HTTPException(status_code=404, detail={"code": "NOT_FOUND", "message": "Academic year not found."})
    return {"academic_year": (await with_relations("academic_years", [row]))[0]}


@router.put("/academic-years/{record_id}")
async def year_update(record_id: str, payload: AcademicYearPayload,
                      user=Depends(require_roles("super_admin"))):
    existing = await db.academic_years.find_one({"id": record_id}, {"_id": 0})
    if not existing: raise HTTPException(status_code=404, detail={"code": "NOT_FOUND", "message": "Academic year not found."})
    errors = await validate_year(payload, record_id)
    if not transition_allowed(existing["status"], payload.status):
        errors["status"] = "That academic-year status transition is not allowed."
    if errors: validation_error(errors)
    now = now_iso()
    if payload.is_current:
        await db.academic_years.update_many({"programme_id": payload.programme_id, "id": {"$ne": record_id}}, {"$set": {"is_current": False, "updated_at": now}})
    update = {**payload.model_dump(), "name": clean(payload.name), "updated_at": now}
    await db.academic_years.update_one({"id": record_id}, {"$set": update})
    return await year_detail(record_id, user)


async def validate_batch(payload, exclude_id=None):
    errors = {}
    for field in ("name", "code", "admission_year"):
        if not clean(getattr(payload, field)): errors[field] = f"{field.replace('_', ' ').capitalize()} is required."
    if payload.status not in LIFECYCLE_STATUSES: errors["status"] = "Select a valid status."
    date_error = validate_dates(payload.start_date, payload.expected_completion_date, "Expected completion date")
    if date_error: errors["expected_completion_date"] = date_error
    programme = await db.programmes.find_one({"id": payload.programme_id, "status": {"$ne": "archived"}})
    year = await db.academic_years.find_one({"id": payload.academic_year_id, "programme_id": payload.programme_id, "status": {"$ne": "archived"}})
    if not programme: errors["programme_id"] = "Select an available programme."
    if not year: errors["academic_year_id"] = "Select an academic year belonging to the programme."
    duplicate = {"programme_id": payload.programme_id, "code": clean(payload.code).upper()}
    if exclude_id: duplicate["id"] = {"$ne": exclude_id}
    if await db.batches.find_one(duplicate): errors["code"] = "This batch code already exists for the programme."
    return errors


@router.get("/batches")
async def batch_list(search: str | None = Query(None), status_filter: str | None = Query(None),
                     page: int = Query(1, ge=1), page_size: int = Query(10, ge=1, le=100),
                     user=Depends(require_roles("super_admin"))):
    rows, pagination = await list_rows("batches", search, status_filter, page, page_size, ["name", "code", "admission_year"])
    return {"batches": await with_relations("batches", rows), "pagination": pagination}


@router.post("/batches", status_code=201)
async def batch_create(payload: BatchPayload, user=Depends(require_roles("super_admin"))):
    errors = await validate_batch(payload)
    if errors: validation_error(errors)
    now = now_iso()
    row = {**payload.model_dump(), "id": str(uuid.uuid4()), "name": clean(payload.name),
           "code": clean(payload.code).upper(), "created_at": now, "updated_at": now}
    await db.batches.insert_one(row)
    row.pop("_id", None)
    return {"batch": row}


@router.get("/batches/{record_id}")
async def batch_detail(record_id: str, user=Depends(require_roles("super_admin"))):
    row = await db.batches.find_one({"id": record_id}, {"_id": 0})
    if not row: raise HTTPException(status_code=404, detail={"code": "NOT_FOUND", "message": "Batch not found."})
    return {"batch": (await with_relations("batches", [row]))[0]}


@router.put("/batches/{record_id}")
async def batch_update(record_id: str, payload: BatchPayload,
                       user=Depends(require_roles("super_admin"))):
    existing = await db.batches.find_one({"id": record_id}, {"_id": 0})
    if not existing: raise HTTPException(status_code=404, detail={"code": "NOT_FOUND", "message": "Batch not found."})
    errors = await validate_batch(payload, record_id)
    if not transition_allowed(existing["status"], payload.status):
        errors["status"] = "That batch status transition is not allowed."
    if errors: validation_error(errors)
    update = {**payload.model_dump(), "name": clean(payload.name), "code": clean(payload.code).upper(), "updated_at": now_iso()}
    await db.batches.update_one({"id": record_id}, {"$set": update})
    return await batch_detail(record_id, user)


async def validate_semester(payload, exclude_id=None):
    errors = {}
    if not clean(payload.name): errors["name"] = "Semester name is required."
    if payload.status not in LIFECYCLE_STATUSES: errors["status"] = "Select a valid status."
    date_error = validate_dates(payload.start_date, payload.end_date)
    if date_error: errors["end_date"] = date_error
    batch = await db.batches.find_one({"id": payload.batch_id, "programme_id": payload.programme_id, "status": {"$ne": "archived"}})
    if not batch: errors["batch_id"] = "Select a batch belonging to the programme."
    duplicate = {"programme_id": payload.programme_id, "batch_id": payload.batch_id, "number": payload.number}
    if exclude_id: duplicate["id"] = {"$ne": exclude_id}
    if await db.semesters.find_one(duplicate): errors["number"] = "This semester number already exists for the programme and batch."
    if payload.is_current and payload.status != "active": errors["is_current"] = "Only an active semester can be current."
    return errors


@router.get("/semesters")
async def semester_list(search: str | None = Query(None), status_filter: str | None = Query(None),
                        page: int = Query(1, ge=1), page_size: int = Query(10, ge=1, le=100),
                        user=Depends(require_roles("super_admin"))):
    rows, pagination = await list_rows("semesters", search, status_filter, page, page_size, ["name"])
    return {"semesters": await with_relations("semesters", rows), "pagination": pagination}


@router.post("/semesters", status_code=201)
async def semester_create(payload: SemesterPayload, user=Depends(require_roles("super_admin"))):
    errors = await validate_semester(payload)
    if errors: validation_error(errors)
    now = now_iso()
    row = {**payload.model_dump(), "id": str(uuid.uuid4()), "name": clean(payload.name), "created_at": now, "updated_at": now}
    if payload.is_current:
        await db.semesters.update_many({"programme_id": payload.programme_id, "batch_id": payload.batch_id}, {"$set": {"is_current": False, "updated_at": now}})
    await db.semesters.insert_one(row)
    row.pop("_id", None)
    return {"semester": row}


@router.get("/semesters/{record_id}")
async def semester_detail(record_id: str, user=Depends(require_roles("super_admin"))):
    row = await db.semesters.find_one({"id": record_id}, {"_id": 0})
    if not row: raise HTTPException(status_code=404, detail={"code": "NOT_FOUND", "message": "Semester not found."})
    return {"semester": (await with_relations("semesters", [row]))[0]}


@router.put("/semesters/{record_id}")
async def semester_update(record_id: str, payload: SemesterPayload,
                          user=Depends(require_roles("super_admin"))):
    existing = await db.semesters.find_one({"id": record_id}, {"_id": 0})
    if not existing: raise HTTPException(status_code=404, detail={"code": "NOT_FOUND", "message": "Semester not found."})
    errors = await validate_semester(payload, record_id)
    if not transition_allowed(existing["status"], payload.status):
        errors["status"] = "That semester status transition is not allowed."
    if errors: validation_error(errors)
    now = now_iso()
    if payload.is_current:
        await db.semesters.update_many({"programme_id": payload.programme_id, "batch_id": payload.batch_id, "id": {"$ne": record_id}}, {"$set": {"is_current": False, "updated_at": now}})
    update = {**payload.model_dump(), "name": clean(payload.name), "updated_at": now}
    await db.semesters.update_one({"id": record_id}, {"$set": update})
    return await semester_detail(record_id, user)


async def lifecycle_status(collection, record_id, payload):
    row = await db[collection].find_one({"id": record_id}, {"_id": 0})
    if not row: raise HTTPException(status_code=404, detail={"code": "NOT_FOUND", "message": "Academic record not found."})
    if payload.status not in TRANSITIONS.get(row["status"], set()):
        raise HTTPException(status_code=409, detail={"code": "INVALID_TRANSITION", "message": "That status transition is not allowed."})
    update = {"status": payload.status, "updated_at": now_iso()}
    if payload.status != "active" and "is_current" in row: update["is_current"] = False
    await db[collection].update_one({"id": record_id}, {"$set": update})
    return {"ok": True, "status": payload.status}


@router.patch("/academic-years/{record_id}/status")
async def year_status(record_id: str, payload: StatusPayload, user=Depends(require_roles("super_admin"))):
    return await lifecycle_status("academic_years", record_id, payload)


@router.patch("/batches/{record_id}/status")
async def batch_status(record_id: str, payload: StatusPayload, user=Depends(require_roles("super_admin"))):
    return await lifecycle_status("batches", record_id, payload)


@router.patch("/semesters/{record_id}/status")
async def semester_status(record_id: str, payload: StatusPayload, user=Depends(require_roles("super_admin"))):
    return await lifecycle_status("semesters", record_id, payload)

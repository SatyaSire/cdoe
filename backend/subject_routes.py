"""Super Admin subject catalogue, allocations, elective rules and credit summaries."""
import re
import uuid

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field

from auth_core import require_roles
from db import db
from subject_service import clean, historical_enrollment_exists, now_iso

router = APIRouter(prefix="/admin/subjects", tags=["Subject and credit management"])

CATEGORIES = {"compulsory", "elective", "optional", "project_dissertation", "practical_laboratory"}
STATUSES = {"active", "inactive", "archived"}
CLASSIFICATIONS = {"compulsory", "elective", "optional", "project_dissertation", "practical_laboratory"}


class SubjectPayload(BaseModel):
    code: str
    name: str
    short_name: str
    description: str = ""
    programme_id: str
    category: str
    credits: int = Field(ge=0, le=100)
    status: str = "active"


class AllocationPayload(BaseModel):
    programme_id: str
    academic_year_id: str
    batch_id: str
    semester_id: str
    subject_id: str
    classification: str
    credits: int = Field(ge=0, le=100)
    status: str = "active"
    elective_group_id: str | None = None


class GroupPayload(BaseModel):
    id: str | None = None
    name: str
    programme_id: str
    academic_year_id: str
    batch_id: str
    semester_id: str
    required_selections: int = Field(ge=0, le=20)
    status: str = "active"


class StatusPayload(BaseModel):
    status: str


def validation(errors):
    raise HTTPException(status_code=422, detail={"code": "VALIDATION", "errors": errors})


async def subject_or_404(record_id):
    row = await db.subjects.find_one({"id": record_id}, {"_id": 0})
    if not row:
        raise HTTPException(status_code=404, detail={"code": "NOT_FOUND", "message": "Subject not found."})
    return row


async def allocation_or_404(record_id):
    row = await db.subject_allocations.find_one({"id": record_id}, {"_id": 0})
    if not row:
        raise HTTPException(status_code=404, detail={"code": "NOT_FOUND", "message": "Subject allocation not found."})
    return row


async def enrich_allocations(rows):
    for row in rows:
        row["subject"] = await db.subjects.find_one({"id": row["subject_id"]}, {"_id": 0})
        row["programme"] = await db.programmes.find_one({"id": row["programme_id"]}, {"_id": 0, "name": 1, "code": 1})
        row["academic_year"] = await db.academic_years.find_one({"id": row["academic_year_id"]}, {"_id": 0, "name": 1})
        row["batch"] = await db.batches.find_one({"id": row["batch_id"]}, {"_id": 0, "name": 1, "code": 1})
        row["semester"] = await db.semesters.find_one({"id": row["semester_id"]}, {"_id": 0, "name": 1, "number": 1})
        row["elective_group"] = await db.elective_groups.find_one({"id": row.get("elective_group_id")}, {"_id": 0}) if row.get("elective_group_id") else None
        row["credit_consistent"] = not row["subject"] or row["credits"] == row["subject"]["credits"]
    return rows


@router.get("/meta")
async def meta(user=Depends(require_roles("super_admin"))):
    return {
        "programmes": await db.programmes.find({"status": {"$ne": "archived"}}, {"_id": 0}).sort("name", 1).to_list(100),
        "academic_years": await db.academic_years.find({"status": {"$ne": "archived"}}, {"_id": 0}).sort("name", 1).to_list(100),
        "batches": await db.batches.find({"status": {"$ne": "archived"}}, {"_id": 0}).sort("code", 1).to_list(100),
        "semesters": await db.semesters.find({"status": {"$ne": "archived"}}, {"_id": 0}).sort([("batch_id", 1), ("number", 1)]).to_list(500),
        "categories": sorted(CATEGORIES), "classifications": sorted(CLASSIFICATIONS),
        "statuses": sorted(STATUSES),
    }


@router.get("/summary")
async def summary(user=Depends(require_roles("super_admin"))):
    active_allocations = await db.subject_allocations.find({"status": "active"}, {"_id": 0}).to_list(2000)
    return {"summary": {
        "catalogue_subjects": await db.subjects.count_documents({"status": {"$ne": "archived"}}),
        "active_allocations": len(active_allocations),
        "compulsory_credits": sum(row["credits"] for row in active_allocations if row["classification"] != "elective"),
        "elective_credits": sum(row["credits"] for row in active_allocations if row["classification"] == "elective"),
    }}


@router.get("")
async def list_subjects(search: str | None = Query(None), programme_id: str | None = None,
                        category: str | None = None, status_filter: str | None = None,
                        page: int = Query(1, ge=1), page_size: int = Query(10, ge=1, le=100),
                        user=Depends(require_roles("super_admin"))):
    query = {}
    if search:
        term = re.escape(search.strip())
        query["$or"] = [{"code": {"$regex": term, "$options": "i"}}, {"name": {"$regex": term, "$options": "i"}}]
    for key, value in (("programme_id", programme_id), ("category", category), ("status", status_filter)):
        if value: query[key] = value
    total = await db.subjects.count_documents(query)
    rows = await db.subjects.find(query, {"_id": 0}).sort("created_at", -1).skip((page - 1) * page_size).limit(page_size).to_list(page_size)
    for row in rows:
        row["programme"] = await db.programmes.find_one({"id": row["programme_id"]}, {"_id": 0, "name": 1, "code": 1})
        row["allocation_count"] = await db.subject_allocations.count_documents({"subject_id": row["id"]})
    return {"subjects": rows, "pagination": {"page": page, "page_size": page_size, "total": total,
            "pages": max(1, (total + page_size - 1) // page_size)}}


async def validate_subject(payload, exclude=None):
    errors = {}
    code = clean(payload.code).upper()
    for field in ("code", "name", "short_name"):
        if not clean(getattr(payload, field)): errors[field] = f"{field.replace('_', ' ').capitalize()} is required."
    if payload.category not in CATEGORIES: errors["category"] = "Select a valid category."
    if payload.status not in STATUSES: errors["status"] = "Select a valid status."
    if not await db.programmes.find_one({"id": payload.programme_id, "status": {"$ne": "archived"}}):
        errors["programme_id"] = "Select an available programme."
    duplicate = {"programme_id": payload.programme_id, "code": code}
    if exclude: duplicate["id"] = {"$ne": exclude}
    if await db.subjects.find_one(duplicate): errors["code"] = "This subject code already exists for the programme."
    return errors, code


@router.post("", status_code=201)
async def create_subject(payload: SubjectPayload, user=Depends(require_roles("super_admin"))):
    errors, code = await validate_subject(payload)
    if errors: validation(errors)
    now = now_iso()
    row = {**payload.model_dump(), "id": str(uuid.uuid4()), "code": code,
           "name": clean(payload.name), "short_name": clean(payload.short_name),
           "created_at": now, "updated_at": now}
    await db.subjects.insert_one(row)
    row.pop("_id", None)
    return {"subject": row}


@router.get("/{record_id}")
async def subject_detail(record_id: str, user=Depends(require_roles("super_admin"))):
    return {"subject": await subject_or_404(record_id)}


@router.put("/{record_id}")
async def update_subject(record_id: str, payload: SubjectPayload, user=Depends(require_roles("super_admin"))):
    existing = await subject_or_404(record_id)
    if existing["programme_id"] != payload.programme_id:
        allocations = await db.subject_allocations.find(
            {"subject_id": record_id}, {"_id": 0, "id": 1}).to_list(5000)
        if allocations and await db.syllabuses.find_one(
                {"allocation_id": {"$in": [row["id"] for row in allocations]}}, {"_id": 0, "id": 1}):
            raise HTTPException(status_code=409, detail={"code": "SYLLABUS_REFERENCE",
                  "message": "This subject is referenced by syllabus history. Its programme relationship cannot be changed."})
    errors, code = await validate_subject(payload, record_id)
    if errors: validation(errors)
    update = {**payload.model_dump(), "code": code, "name": clean(payload.name),
              "short_name": clean(payload.short_name), "updated_at": now_iso()}
    await db.subjects.update_one({"id": record_id}, {"$set": update})
    return {"subject": await subject_or_404(record_id)}


@router.patch("/{record_id}/status")
async def subject_status(record_id: str, payload: StatusPayload, user=Depends(require_roles("super_admin"))):
    await subject_or_404(record_id)
    if payload.status not in STATUSES: validation({"status": "Select a valid status."})
    await db.subjects.update_one({"id": record_id}, {"$set": {"status": payload.status, "updated_at": now_iso()}})
    if payload.status != "active":
        await db.subject_allocations.update_many({"subject_id": record_id}, {"$set": {"status": "inactive", "updated_at": now_iso()}})
    return {"ok": True, "status": payload.status}


@router.get("/allocations/list")
async def allocations(programme_id: str | None = None, academic_year_id: str | None = None,
                      batch_id: str | None = None, semester_id: str | None = None,
                      classification: str | None = None, status_filter: str | None = None,
                      user=Depends(require_roles("super_admin"))):
    query = {}
    for key, value in (("programme_id", programme_id), ("academic_year_id", academic_year_id),
                       ("batch_id", batch_id), ("semester_id", semester_id),
                       ("classification", classification), ("status", status_filter)):
        if value: query[key] = value
    rows = await db.subject_allocations.find(query, {"_id": 0}).sort("created_at", 1).to_list(1000)
    return {"allocations": await enrich_allocations(rows)}


async def validate_allocation(payload, exclude=None):
    errors = {}
    if payload.classification not in CLASSIFICATIONS: errors["classification"] = "Select a valid classification."
    if payload.status not in {"active", "inactive"}: errors["status"] = "Select a valid status."
    subject = await db.subjects.find_one({"id": payload.subject_id, "programme_id": payload.programme_id, "status": "active"}, {"_id": 0})
    batch = await db.batches.find_one({"id": payload.batch_id, "programme_id": payload.programme_id,
                                      "academic_year_id": payload.academic_year_id}, {"_id": 0})
    term = await db.semesters.find_one({"id": payload.semester_id, "programme_id": payload.programme_id,
                                       "batch_id": payload.batch_id}, {"_id": 0})
    if not subject: errors["subject_id"] = "Select an active catalogue subject for the programme."
    if not batch: errors["batch_id"] = "Select a batch belonging to the academic offering."
    if not term: errors["semester_id"] = "Select a semester belonging to the batch."
    duplicate = {key: getattr(payload, key) for key in ("programme_id", "academic_year_id", "batch_id", "semester_id", "subject_id")}
    if exclude: duplicate["id"] = {"$ne": exclude}
    if await db.subject_allocations.find_one(duplicate): errors["subject_id"] = "This subject is already allocated to the offering."
    if payload.classification == "elective" and not payload.elective_group_id:
        errors["elective_group_id"] = "Select an elective group."
    elif payload.classification == "elective" and not await db.elective_groups.find_one({
            "id": payload.elective_group_id, "programme_id": payload.programme_id,
            "academic_year_id": payload.academic_year_id, "batch_id": payload.batch_id,
            "semester_id": payload.semester_id, "status": "active"}):
        errors["elective_group_id"] = "Select an active elective group for this offering."
    if subject and payload.credits != subject["credits"]:
        errors["credits"] = f"Allocation credits must match the catalogue value of {subject['credits']}."
    return errors


@router.post("/allocations", status_code=201)
async def create_allocation(payload: AllocationPayload, user=Depends(require_roles("super_admin"))):
    errors = await validate_allocation(payload)
    if errors: validation(errors)
    now = now_iso()
    row = {**payload.model_dump(), "id": str(uuid.uuid4()), "created_at": now, "updated_at": now}
    await db.subject_allocations.insert_one(row)
    row.pop("_id", None)
    return {"allocation": (await enrich_allocations([row]))[0]}


@router.put("/allocations/{record_id}")
async def update_allocation(record_id: str, payload: AllocationPayload, user=Depends(require_roles("super_admin"))):
    existing = await allocation_or_404(record_id)
    syllabus = await db.syllabuses.find_one({"allocation_id": record_id}, {"_id": 0, "id": 1})
    offering_fields = ("programme_id", "academic_year_id", "batch_id", "semester_id", "subject_id")
    if syllabus and any(getattr(payload, field) != existing[field] for field in offering_fields):
        raise HTTPException(status_code=409, detail={"code": "SYLLABUS_REFERENCE",
              "message": "This subject offering is referenced by a syllabus version. Its academic relationships cannot be changed."})
    errors = await validate_allocation(payload, record_id)
    if errors: validation(errors)
    await db.subject_allocations.update_one({"id": record_id}, {"$set": {**payload.model_dump(), "updated_at": now_iso()}})
    return {"allocation": (await enrich_allocations([await allocation_or_404(record_id)]))[0]}


@router.delete("/allocations/{record_id}")
async def remove_allocation(record_id: str, user=Depends(require_roles("super_admin"))):
    row = await allocation_or_404(record_id)
    if await db.syllabuses.find_one({"allocation_id": record_id}, {"_id": 0, "id": 1}):
        raise HTTPException(status_code=409, detail={"code": "SYLLABUS_REFERENCE",
              "message": "This subject offering is referenced by syllabus history and cannot be removed. Mark it inactive instead."})
    if await historical_enrollment_exists(row):
        raise HTTPException(status_code=409, detail={"code": "HISTORICAL_ENROLLMENT",
              "message": "This allocation is referenced by a historical student enrollment and cannot be removed. Mark it inactive instead."})
    await db.subject_allocations.delete_one({"id": record_id})
    return {"ok": True}


@router.get("/elective-groups/list")
async def groups(programme_id: str | None = None, batch_id: str | None = None,
                 semester_id: str | None = None, user=Depends(require_roles("super_admin"))):
    query = {}
    for key, value in (("programme_id", programme_id), ("batch_id", batch_id), ("semester_id", semester_id)):
        if value: query[key] = value
    return {"elective_groups": await db.elective_groups.find(query, {"_id": 0}).sort("name", 1).to_list(200)}


@router.put("/elective-groups/configure")
async def upsert_group(payload: GroupPayload, user=Depends(require_roles("super_admin"))):
    errors = {}
    if not clean(payload.name): errors["name"] = "Group name is required."
    if payload.status not in {"active", "inactive"}: errors["status"] = "Select a valid status."
    if errors: validation(errors)
    now = now_iso()
    record_id = payload.id or str(uuid.uuid4())
    row = {**payload.model_dump(exclude={"id"}), "id": record_id, "updated_at": now}
    await db.elective_groups.update_one({"id": record_id},
        {"$set": row, "$setOnInsert": {"created_at": now}}, upsert=True)
    return {"elective_group": await db.elective_groups.find_one({"id": record_id}, {"_id": 0})}


@router.get("/credits/summary")
async def credit_summary(programme_id: str | None = None, academic_year_id: str | None = None,
                         batch_id: str | None = None, semester_id: str | None = None,
                         user=Depends(require_roles("super_admin"))):
    query = {"status": "active"}
    for key, value in (("programme_id", programme_id), ("academic_year_id", academic_year_id),
                       ("batch_id", batch_id), ("semester_id", semester_id)):
        if value: query[key] = value
    rows = await db.subject_allocations.find(query, {"_id": 0}).to_list(2000)
    groups = await db.elective_groups.find({**{k: v for k, v in query.items() if k != "status"},
                                             "status": "active"}, {"_id": 0}).to_list(200)
    catalogue = {row["id"]: row async for row in db.subjects.find(
        {"id": {"$in": [item["subject_id"] for item in rows]}}, {"_id": 0})}
    compulsory = sum(row["credits"] for row in rows if row["classification"] != "elective")
    elective_options = sum(row["credits"] for row in rows if row["classification"] == "elective")
    required_elective_credits = 0
    for group in groups:
        options = sorted(row["credits"] for row in rows if row.get("elective_group_id") == group["id"])
        required_elective_credits += sum(options[:group["required_selections"]])
    inconsistencies = [{
        "allocation_id": row["id"], "code": catalogue.get(row["subject_id"], {}).get("code"),
        "catalogue_credits": catalogue.get(row["subject_id"], {}).get("credits"),
        "allocation_credits": row["credits"],
    } for row in rows if catalogue.get(row["subject_id"]) and
        catalogue[row["subject_id"]]["credits"] != row["credits"]]
    return {"credits": {
        "compulsory": compulsory, "elective_options": elective_options,
        "required_elective_count": sum(group["required_selections"] for group in groups),
        "required_elective_credits": required_elective_credits,
        "semester_total": compulsory + required_elective_credits,
        "programme_total": compulsory + required_elective_credits,
        "inconsistencies": inconsistencies,
    }}

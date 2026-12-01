"""Super Admin APIs for syllabus versions and curriculum structure."""
import uuid
from datetime import date

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from pymongo.errors import DuplicateKeyError

from auth_core import require_roles
from db import db
from syllabus_service import (
    clean, enrich_syllabus, enrich_syllabuses, find_node, find_parent,
    find_parent_path, hierarchy_metrics, now_iso,
)

router = APIRouter(prefix="/admin/syllabuses", tags=["Syllabus management"])
SYLLABUS_STATUSES = {"draft", "published", "archived"}
NODE_STATUSES = {"active", "archived"}


class SyllabusPayload(BaseModel):
    title: str
    description: str = ""
    allocation_id: str
    effective_academic_year_id: str
    effective_date: str


class SyllabusUpdatePayload(BaseModel):
    title: str
    description: str = ""
    effective_academic_year_id: str
    effective_date: str


class UnitPayload(BaseModel):
    number: int = Field(ge=1)
    title: str
    description: str = ""
    learning_objectives: list[str] = Field(default_factory=list)
    estimated_teaching_hours: float = Field(ge=0)
    display_order: int = Field(ge=0)


class ChapterPayload(BaseModel):
    number: int = Field(ge=1)
    title: str
    description: str = ""
    learning_objectives: list[str] = Field(default_factory=list)
    estimated_teaching_hours: float = Field(ge=0)
    display_order: int = Field(ge=0)


class TopicPayload(BaseModel):
    title: str
    description: str = ""
    learning_objectives: list[str] = Field(default_factory=list)
    estimated_teaching_hours: float = Field(ge=0)
    display_order: int = Field(ge=0)


class SubtopicPayload(BaseModel):
    title: str
    description: str = ""
    display_order: int = Field(ge=0)


class ReorderPayload(BaseModel):
    ids: list[str]


class NodeStatusPayload(BaseModel):
    status: str


def fail_validation(errors):
    raise HTTPException(status_code=422, detail={"code": "VALIDATION", "errors": errors})


def not_found(message):
    raise HTTPException(status_code=404, detail={"code": "NOT_FOUND", "message": message})


async def syllabus_or_404(syllabus_id):
    row = await db.syllabuses.find_one({"id": syllabus_id}, {"_id": 0})
    if not row:
        not_found("Syllabus not found.")
    return row


async def editable_syllabus(syllabus_id):
    row = await syllabus_or_404(syllabus_id)
    if row["status"] != "draft":
        raise HTTPException(status_code=409, detail={
            "code": "REVISION_REQUIRED",
            "message": "Published or archived syllabuses are immutable. Create a new draft version to make changes.",
        })
    return row


async def validate_allocation(allocation_id, allow_inactive=False):
    status_filter = {"$ne": "archived"} if allow_inactive else "active"
    allocation = await db.subject_allocations.find_one(
        {"id": allocation_id, "status": status_filter}, {"_id": 0})
    if not allocation:
        message = "Select an existing subject allocation." if allow_inactive else "Select an existing active subject allocation."
        return None, {"allocation_id": message}
    programme_id = allocation["programme_id"]
    if not await db.programmes.find_one({"id": programme_id, "status": {"$ne": "archived"}}):
        return None, {"allocation_id": "The subject allocation references an unavailable programme."}
    if not await db.academic_years.find_one({
            "id": allocation["academic_year_id"], "programme_id": programme_id,
            "status": {"$ne": "archived"}}):
        return None, {"allocation_id": "The subject allocation references an unrelated or unavailable academic year."}
    if not await db.batches.find_one({
            "id": allocation["batch_id"], "programme_id": programme_id,
            "academic_year_id": allocation["academic_year_id"],
            "status": {"$ne": "archived"}}):
        return None, {"allocation_id": "The subject allocation references an unrelated or unavailable batch."}
    if not await db.semesters.find_one({
            "id": allocation["semester_id"], "programme_id": programme_id,
            "batch_id": allocation["batch_id"], "status": {"$ne": "archived"}}):
        return None, {"allocation_id": "The subject allocation references an unrelated or unavailable semester."}
    if not await db.subjects.find_one({
            "id": allocation["subject_id"], "programme_id": programme_id,
            "status": {"$ne": "archived"}}):
        return None, {"allocation_id": "The subject allocation references an unrelated or unavailable subject."}
    return allocation, {}


async def validate_syllabus_fields(title, year_id, effective_date, allocation, errors):
    if not clean(title):
        errors["title"] = "Syllabus title is required."
    try:
        date.fromisoformat(effective_date)
    except (TypeError, ValueError):
        errors["effective_date"] = "Enter a valid ISO date."
    year = await db.academic_years.find_one(
        {"id": year_id, "programme_id": allocation["programme_id"]}, {"_id": 0})
    if not year:
        errors["effective_academic_year_id"] = "Select an academic year belonging to the programme."
    return year


async def offering_rows(filters):
    query = {"status": {"$ne": "archived"}}
    for field in ("programme_id", "academic_year_id", "batch_id", "semester_id"):
        if filters.get(field):
            query[field] = filters[field]
    allocations = await db.subject_allocations.find(query, {"_id": 0}).sort(
        [("batch_id", 1), ("semester_id", 1), ("subject_id", 1)]).to_list(5000)
    if filters.get("subject_id"):
        allocations = [row for row in allocations if row["subject_id"] == filters["subject_id"]]

    allocation_ids = [row["id"] for row in allocations]
    syllabuses = await db.syllabuses.find(
        {"allocation_id": {"$in": allocation_ids}}, {"_id": 0}).sort(
            [("version", -1), ("updated_at", -1)]).to_list(10000) if allocation_ids else []
    latest = {}
    for row in syllabuses:
        if row["allocation_id"] not in latest:
            latest[row["allocation_id"]] = row

    records = [
        latest.get(allocation["id"], {
            "id": None, "allocation_id": allocation["id"], "version": None,
            "status": "missing", "units": [],
        })
        for allocation in allocations
    ]
    rows = await enrich_syllabuses(records, allocations)
    if filters.get("status_filter"):
        rows = [row for row in rows if row["status"] == filters["status_filter"]]
    return rows, allocations, syllabuses, latest


async def summary_data():
    allocations = await db.subject_allocations.find(
        {"status": {"$ne": "archived"}}, {"_id": 0, "id": 1}).to_list(10000)
    ids = [row["id"] for row in allocations]
    versions = await db.syllabuses.find(
        {"allocation_id": {"$in": ids}}, {"_id": 0}).sort(
            [("version", -1), ("updated_at", -1)]).to_list(10000) if ids else []
    latest = {}
    created = set()
    published = 0
    units = topics = 0
    for row in versions:
        created.add(row["allocation_id"])
        if row["allocation_id"] in latest:
            continue
        latest[row["allocation_id"]] = row
        if row["status"] == "published":
            published += 1
        if row["status"] != "archived":
            metrics = hierarchy_metrics(row)
            units += metrics["total_units"]
            topics += metrics["total_topics"]
    return {
        "total_subject_offerings": len(allocations),
        "syllabuses_created": len(created),
        "subjects_without_syllabuses": max(0, len(allocations) - len(created)),
        "published_syllabuses": published,
        "total_units": units,
        "total_topics": topics,
    }


def ordered(items):
    return sorted(items, key=lambda row: (row.get("display_order", 0), row.get("number", 0)))


def require_active_parent(node, label):
    if not node:
        not_found(f"{label} not found.")
    if node.get("status", "active") != "active":
        raise HTTPException(status_code=409, detail={
            "code": "PARENT_ARCHIVED", "message": f"Restore the {label.lower()} before adding children.",
        })


async def save_units(syllabus_id, syllabus, units, user_id):
    if syllabus.get("status") != "draft":
        raise HTTPException(status_code=409, detail={
            "code": "REVISION_REQUIRED",
            "message": "Published or archived syllabuses cannot be modified.",
        })
    now = now_iso()
    result = await db.syllabuses.update_one(
        {"id": syllabus_id, "status": "draft", "updated_at": syllabus.get("updated_at")},
        {"$set": {"units": units, "updated_by": user_id, "updated_at": now}})
    if not result.matched_count:
        raise HTTPException(status_code=409, detail={
            "code": "SYLLABUS_CHANGED",
            "message": "This syllabus changed while you were editing. Reload it before saving again.",
        })


def clean_payload(payload):
    data = payload.model_dump()
    data["title"] = clean(data["title"])
    data["description"] = clean(data.get("description"))
    data["learning_objectives"] = [clean(value) for value in data.get("learning_objectives", []) if clean(value)]
    return data


async def children_collection(syllabus, parent_id, key):
    parent, ancestors = find_parent_path(syllabus.get("units", []), parent_id, key)
    labels = {
        "chapters": "Unit", "topics": "Chapter", "subtopics": "Topic",
    }
    if not parent:
        not_found(f"{labels[key]} not found.")
    for ancestor in ancestors:
        kind = node_kind(ancestor)
        if kind:
            require_active_parent(ancestor, kind.capitalize())
    require_active_parent(parent, labels[key])
    return parent, parent.setdefault(key, [])


def validate_title(data):
    if not data.get("title"):
        fail_validation({"title": "Title is required."})


def node_kind(node):
    if "parent_topic_id" in node:
        return "subtopic"
    if "subtopics" in node:
        return "topic"
    if "topics" in node:
        return "chapter"
    if "chapters" in node:
        return "unit"
    return None


async def node_status(syllabus_id, node_id, expected_kind, payload, user):
    syllabus = await editable_syllabus(syllabus_id)
    if payload.status not in NODE_STATUSES:
        fail_validation({"status": "Status must be active or archived."})
    node = find_node(syllabus.get("units", []), node_id)
    if not node or node_kind(node) != expected_kind:
        not_found(f"{expected_kind.capitalize()} not found.")
    if payload.status == "archived" and node.get("status", "active") == "active":
        node["archived_at"] = now_iso()
        node["archived_by"] = user["id"]
    if payload.status == "active":
        node.pop("archived_at", None)
        node.pop("archived_by", None)
    node["status"] = payload.status
    node["updated_by"] = user["id"]
    node["updated_at"] = now_iso()
    await save_units(syllabus_id, syllabus, syllabus["units"], user["id"])
    return {"ok": True, "status": payload.status}


@router.get("/meta")
async def meta(user=Depends(require_roles("super_admin"))):
    return {
        "programmes": await db.programmes.find(
            {"status": {"$ne": "archived"}}, {"_id": 0}).sort("name", 1).to_list(500),
        "academic_years": await db.academic_years.find(
            {"status": {"$ne": "archived"}}, {"_id": 0}).sort("name", 1).to_list(1000),
        "batches": await db.batches.find(
            {"status": {"$ne": "archived"}}, {"_id": 0}).sort("code", 1).to_list(1000),
        "semesters": await db.semesters.find(
            {"status": {"$ne": "archived"}}, {"_id": 0}).sort(
                [("batch_id", 1), ("number", 1)]).to_list(2000),
        "subjects": await db.subjects.find(
            {"status": {"$ne": "archived"}}, {"_id": 0}).sort("code", 1).to_list(2000),
    }


@router.get("/summary")
async def summary(user=Depends(require_roles("super_admin"))):
    return {"summary": await summary_data()}


@router.get("")
async def list_syllabuses(
        programme_id: str | None = None, academic_year_id: str | None = None,
        batch_id: str | None = None, semester_id: str | None = None,
        subject_id: str | None = None, status_filter: str | None = None,
        user=Depends(require_roles("super_admin"))):
    if status_filter and status_filter not in (SYLLABUS_STATUSES | {"missing"}):
        fail_validation({"status_filter": "Select a valid syllabus status."})
    filters = locals()
    rows, _, _, _ = await offering_rows(filters)
    return {"syllabuses": rows, "summary": await summary_data()}


@router.post("", status_code=201)
async def create_syllabus(payload: SyllabusPayload, user=Depends(require_roles("super_admin"))):
    allocation, errors = await validate_allocation(payload.allocation_id)
    if errors:
        fail_validation(errors)
    await validate_syllabus_fields(
        payload.title, payload.effective_academic_year_id, payload.effective_date, allocation, errors)
    if errors:
        fail_validation(errors)
    existing = await db.syllabuses.find_one({"allocation_id": payload.allocation_id})
    if existing:
        raise HTTPException(status_code=409, detail={
            "code": "SYLLABUS_EXISTS",
            "message": "Syllabus history already exists for this subject offering. Create an explicit new version instead.",
        })
    now = now_iso()
    row = {
        "id": str(uuid.uuid4()), "allocation_id": allocation["id"],
        "title": clean(payload.title), "description": clean(payload.description),
        "version": 1, "effective_academic_year_id": payload.effective_academic_year_id,
        "effective_date": payload.effective_date, "status": "draft",
        "units": [], "created_by": user["id"], "created_at": now,
        "updated_by": user["id"], "updated_at": now, "published_at": None,
    }
    try:
        await db.syllabuses.insert_one(row)
    except DuplicateKeyError:
        raise HTTPException(status_code=409, detail={
            "code": "SYLLABUS_EXISTS",
            "message": "A syllabus version already exists for this subject offering.",
        })
    return {"syllabus": await enrich_syllabus(row)}


@router.get("/{syllabus_id}/versions")
async def syllabus_versions(syllabus_id: str, user=Depends(require_roles("super_admin"))):
    row = await syllabus_or_404(syllabus_id)
    versions = await db.syllabuses.find(
        {"allocation_id": row["allocation_id"]}, {"_id": 0}).sort("version", -1).to_list(100)
    return {"versions": [{
        "id": item["id"], "version": item["version"], "title": item["title"],
        "status": item["status"], "effective_academic_year_id": item["effective_academic_year_id"],
        "effective_date": item["effective_date"], "published_at": item.get("published_at"),
        "created_at": item["created_at"], "updated_at": item["updated_at"],
    } for item in versions]}


@router.post("/{syllabus_id}/versions", status_code=201)
async def create_version(syllabus_id: str, user=Depends(require_roles("super_admin"))):
    source = await syllabus_or_404(syllabus_id)
    draft = await db.syllabuses.find_one(
        {"allocation_id": source["allocation_id"], "status": "draft"}, {"_id": 0})
    if draft:
        raise HTTPException(status_code=409, detail={
            "code": "DRAFT_EXISTS", "message": "A draft version already exists for this subject offering.",
        })
    newest = await db.syllabuses.find_one(
        {"allocation_id": source["allocation_id"]}, {"_id": 0, "version": 1},
        sort=[("version", -1)])
    now = now_iso()
    version = {**source, "id": str(uuid.uuid4()), "version": newest["version"] + 1,
               "status": "draft", "created_by": user["id"], "created_at": now,
               "updated_by": user["id"], "updated_at": now, "published_at": None}
    version.pop("_id", None)
    try:
        await db.syllabuses.insert_one(version)
    except DuplicateKeyError:
        raise HTTPException(status_code=409, detail={
            "code": "DRAFT_EXISTS",
            "message": "A draft version already exists or the version was created by another administrator.",
        })
    return {"syllabus": await enrich_syllabus(version)}


@router.get("/{syllabus_id}/summary")
async def syllabus_summary(syllabus_id: str, user=Depends(require_roles("super_admin"))):
    row = await syllabus_or_404(syllabus_id)
    return {"summary": hierarchy_metrics(row)}


@router.get("/{syllabus_id}")
async def syllabus_detail(syllabus_id: str, user=Depends(require_roles("super_admin"))):
    return {"syllabus": await enrich_syllabus(await syllabus_or_404(syllabus_id))}


@router.put("/{syllabus_id}")
async def update_syllabus(syllabus_id: str, payload: SyllabusUpdatePayload,
                          user=Depends(require_roles("super_admin"))):
    row = await editable_syllabus(syllabus_id)
    allocation, errors = await validate_allocation(row["allocation_id"], allow_inactive=True)
    if errors:
        fail_validation(errors)
    await validate_syllabus_fields(
        payload.title, payload.effective_academic_year_id, payload.effective_date, allocation, errors)
    if errors:
        fail_validation(errors)
    now = now_iso()
    update = {
        "title": clean(payload.title), "description": clean(payload.description),
        "effective_academic_year_id": payload.effective_academic_year_id,
        "effective_date": payload.effective_date, "updated_by": user["id"], "updated_at": now,
    }
    result = await db.syllabuses.update_one(
        {"id": syllabus_id, "status": "draft", "updated_at": row.get("updated_at")},
        {"$set": update})
    if not result.matched_count:
        raise HTTPException(status_code=409, detail={
            "code": "SYLLABUS_CHANGED",
            "message": "This syllabus changed while you were editing. Reload it before saving again.",
        })
    return {"syllabus": await enrich_syllabus(await syllabus_or_404(syllabus_id))}


@router.patch("/{syllabus_id}/publish")
async def publish_syllabus(syllabus_id: str, user=Depends(require_roles("super_admin"))):
    row = await editable_syllabus(syllabus_id)
    if not row.get("units"):
        fail_validation({"units": "Add at least one unit before publishing."})
    now = now_iso()
    result = await db.syllabuses.update_one(
        {"id": syllabus_id, "status": "draft", "updated_at": row.get("updated_at")}, {"$set": {
        "status": "published", "published_at": now, "updated_by": user["id"], "updated_at": now,
        }})
    if not result.matched_count:
        raise HTTPException(status_code=409, detail={
            "code": "SYLLABUS_CHANGED",
            "message": "This syllabus changed before publishing. Reload it and try again.",
        })
    return {"syllabus": await enrich_syllabus(await syllabus_or_404(syllabus_id))}


@router.patch("/{syllabus_id}/archive")
async def archive_syllabus(syllabus_id: str, user=Depends(require_roles("super_admin"))):
    row = await syllabus_or_404(syllabus_id)
    if row["status"] == "archived":
        return {"ok": True, "status": "archived"}
    now = now_iso()
    await db.syllabuses.update_one({"id": syllabus_id}, {"$set": {
        "status": "archived", "archived_at": now, "archived_by": user["id"],
        "updated_by": user["id"], "updated_at": now,
    }})
    return {"ok": True, "status": "archived"}


@router.post("/{syllabus_id}/units", status_code=201)
async def create_unit(syllabus_id: str, payload: UnitPayload, user=Depends(require_roles("super_admin"))):
    row = await editable_syllabus(syllabus_id)
    data = clean_payload(payload)
    validate_title(data)
    if any(item["number"] == data["number"] for item in row.get("units", [])):
        fail_validation({"number": "This unit number already exists in the syllabus."})
    now = now_iso()
    row.setdefault("units", []).append({
        **data, "id": str(uuid.uuid4()), "status": "active", "chapters": [],
        "created_by": user["id"], "created_at": now,
        "updated_by": user["id"], "updated_at": now,
    })
    await save_units(syllabus_id, row, ordered(row["units"]), user["id"])
    return {"syllabus": await enrich_syllabus(await syllabus_or_404(syllabus_id))}


@router.put("/{syllabus_id}/units/reorder")
async def reorder_units(syllabus_id: str, payload: ReorderPayload, user=Depends(require_roles("super_admin"))):
    row = await editable_syllabus(syllabus_id)
    items = row.get("units", [])
    if len(payload.ids) != len(items) or set(payload.ids) != {item["id"] for item in items}:
        fail_validation({"ids": "Include every unit exactly once to reorder the syllabus."})
    by_id = {item["id"]: item for item in items}
    row["units"] = [by_id[item_id] for item_id in payload.ids]
    for index, item in enumerate(row["units"], 1):
        item["display_order"] = index
    await save_units(syllabus_id, row, row["units"], user["id"])
    return {"syllabus": await enrich_syllabus(await syllabus_or_404(syllabus_id))}


@router.put("/{syllabus_id}/units/{unit_id}")
async def update_unit(syllabus_id: str, unit_id: str, payload: UnitPayload, user=Depends(require_roles("super_admin"))):
    row = await editable_syllabus(syllabus_id)
    node = next((item for item in row.get("units", []) if item["id"] == unit_id), None)
    if not node:
        not_found("Unit not found.")
    data = clean_payload(payload)
    validate_title(data)
    if any(item["id"] != unit_id and item["number"] == data["number"] for item in row["units"]):
        fail_validation({"number": "This unit number already exists in the syllabus."})
    node.update(data)
    node["updated_by"] = user["id"]
    node["updated_at"] = now_iso()
    await save_units(syllabus_id, row, row["units"], user["id"])
    return {"syllabus": await enrich_syllabus(await syllabus_or_404(syllabus_id))}


@router.patch("/{syllabus_id}/units/{unit_id}/status")
async def unit_status(syllabus_id: str, unit_id: str, payload: NodeStatusPayload, user=Depends(require_roles("super_admin"))):
    return await node_status(syllabus_id, unit_id, "unit", payload, user)


@router.post("/{syllabus_id}/units/{unit_id}/chapters", status_code=201)
async def create_chapter(syllabus_id: str, unit_id: str, payload: ChapterPayload,
                         user=Depends(require_roles("super_admin"))):
    row = await editable_syllabus(syllabus_id)
    _, chapters = await children_collection(row, unit_id, "chapters")
    data = clean_payload(payload)
    validate_title(data)
    if any(item["number"] == data["number"] for item in chapters):
        fail_validation({"number": "This chapter number already exists in the unit."})
    now = now_iso()
    chapters.append({**data, "id": str(uuid.uuid4()), "status": "active", "topics": [],
                     "created_by": user["id"], "created_at": now,
                     "updated_by": user["id"], "updated_at": now})
    await save_units(syllabus_id, row, row["units"], user["id"])
    return {"syllabus": await enrich_syllabus(await syllabus_or_404(syllabus_id))}


@router.put("/{syllabus_id}/units/{unit_id}/chapters/reorder")
async def reorder_chapters(syllabus_id: str, unit_id: str, payload: ReorderPayload,
                           user=Depends(require_roles("super_admin"))):
    row = await editable_syllabus(syllabus_id)
    _, chapters = await children_collection(row, unit_id, "chapters")
    if len(payload.ids) != len(chapters) or set(payload.ids) != {item["id"] for item in chapters}:
        fail_validation({"ids": "Include every chapter exactly once to reorder the unit."})
    by_id = {item["id"]: item for item in chapters}
    reordered = [by_id[item_id] for item_id in payload.ids]
    for index, item in enumerate(reordered, 1):
        item["display_order"] = index
    parent = find_parent(row["units"], unit_id, "chapters")
    parent["chapters"] = reordered
    await save_units(syllabus_id, row, row["units"], user["id"])
    return {"syllabus": await enrich_syllabus(await syllabus_or_404(syllabus_id))}


@router.put("/{syllabus_id}/chapters/{chapter_id}")
async def update_chapter(syllabus_id: str, chapter_id: str, payload: ChapterPayload,
                         user=Depends(require_roles("super_admin"))):
    row = await editable_syllabus(syllabus_id)
    node = find_node(row["units"], chapter_id)
    if not node or "topics" not in node:
        not_found("Chapter not found.")
    data = clean_payload(payload)
    validate_title(data)
    parent = next((unit for unit in row["units"]
                   if any(chapter["id"] == chapter_id for chapter in unit.get("chapters", []))), None)
    if not parent:
        not_found("Chapter not found.")
    if any(item["id"] != chapter_id and item["number"] == data["number"] for item in parent["chapters"]):
        fail_validation({"number": "This chapter number already exists in the unit."})
    node.update(data)
    node["updated_by"] = user["id"]
    node["updated_at"] = now_iso()
    await save_units(syllabus_id, row, row["units"], user["id"])
    return {"syllabus": await enrich_syllabus(await syllabus_or_404(syllabus_id))}


@router.patch("/{syllabus_id}/chapters/{chapter_id}/status")
async def chapter_status(syllabus_id: str, chapter_id: str, payload: NodeStatusPayload,
                         user=Depends(require_roles("super_admin"))):
    return await node_status(syllabus_id, chapter_id, "chapter", payload, user)


@router.post("/{syllabus_id}/chapters/{chapter_id}/topics", status_code=201)
async def create_topic(syllabus_id: str, chapter_id: str, payload: TopicPayload,
                       user=Depends(require_roles("super_admin"))):
    row = await editable_syllabus(syllabus_id)
    _, topics = await children_collection(row, chapter_id, "topics")
    data = clean_payload(payload)
    validate_title(data)
    now = now_iso()
    topics.append({**data, "id": str(uuid.uuid4()), "status": "active", "subtopics": [],
                   "created_by": user["id"], "created_at": now,
                   "updated_by": user["id"], "updated_at": now})
    await save_units(syllabus_id, row, row["units"], user["id"])
    return {"syllabus": await enrich_syllabus(await syllabus_or_404(syllabus_id))}


@router.put("/{syllabus_id}/chapters/{chapter_id}/topics/reorder")
async def reorder_topics(syllabus_id: str, chapter_id: str, payload: ReorderPayload,
                        user=Depends(require_roles("super_admin"))):
    row = await editable_syllabus(syllabus_id)
    _, topics = await children_collection(row, chapter_id, "topics")
    if len(payload.ids) != len(topics) or set(payload.ids) != {item["id"] for item in topics}:
        fail_validation({"ids": "Include every topic exactly once to reorder the chapter."})
    by_id = {item["id"]: item for item in topics}
    reordered = [by_id[item_id] for item_id in payload.ids]
    for index, item in enumerate(reordered, 1):
        item["display_order"] = index
    parent = find_parent(row["units"], chapter_id, "topics")
    parent["topics"] = reordered
    await save_units(syllabus_id, row, row["units"], user["id"])
    return {"syllabus": await enrich_syllabus(await syllabus_or_404(syllabus_id))}


@router.put("/{syllabus_id}/topics/{topic_id}")
async def update_topic(syllabus_id: str, topic_id: str, payload: TopicPayload,
                       user=Depends(require_roles("super_admin"))):
    row = await editable_syllabus(syllabus_id)
    node = find_node(row["units"], topic_id)
    if not node or "subtopics" not in node:
        not_found("Topic not found.")
    data = clean_payload(payload)
    validate_title(data)
    node.update(data)
    node["updated_by"] = user["id"]
    node["updated_at"] = now_iso()
    await save_units(syllabus_id, row, row["units"], user["id"])
    return {"syllabus": await enrich_syllabus(await syllabus_or_404(syllabus_id))}


@router.patch("/{syllabus_id}/topics/{topic_id}/status")
async def topic_status(syllabus_id: str, topic_id: str, payload: NodeStatusPayload,
                       user=Depends(require_roles("super_admin"))):
    return await node_status(syllabus_id, topic_id, "topic", payload, user)


@router.post("/{syllabus_id}/topics/{topic_id}/subtopics", status_code=201)
async def create_subtopic(syllabus_id: str, topic_id: str, payload: SubtopicPayload,
                          user=Depends(require_roles("super_admin"))):
    row = await editable_syllabus(syllabus_id)
    _, subtopics = await children_collection(row, topic_id, "subtopics")
    data = clean_payload(payload)
    validate_title(data)
    now = now_iso()
    subtopics.append({**data, "id": str(uuid.uuid4()), "status": "active",
                      "parent_topic_id": topic_id, "created_by": user["id"],
                      "created_at": now, "updated_by": user["id"], "updated_at": now})
    await save_units(syllabus_id, row, row["units"], user["id"])
    return {"syllabus": await enrich_syllabus(await syllabus_or_404(syllabus_id))}


@router.put("/{syllabus_id}/topics/{topic_id}/subtopics/reorder")
async def reorder_subtopics(syllabus_id: str, topic_id: str, payload: ReorderPayload,
                            user=Depends(require_roles("super_admin"))):
    row = await editable_syllabus(syllabus_id)
    _, subtopics = await children_collection(row, topic_id, "subtopics")
    if len(payload.ids) != len(subtopics) or set(payload.ids) != {item["id"] for item in subtopics}:
        fail_validation({"ids": "Include every subtopic exactly once to reorder the topic."})
    by_id = {item["id"]: item for item in subtopics}
    reordered = [by_id[item_id] for item_id in payload.ids]
    for index, item in enumerate(reordered, 1):
        item["display_order"] = index
    parent = find_parent(row["units"], topic_id, "subtopics")
    parent["subtopics"] = reordered
    await save_units(syllabus_id, row, row["units"], user["id"])
    return {"syllabus": await enrich_syllabus(await syllabus_or_404(syllabus_id))}


@router.put("/{syllabus_id}/subtopics/{subtopic_id}")
async def update_subtopic(syllabus_id: str, subtopic_id: str, payload: SubtopicPayload,
                          user=Depends(require_roles("super_admin"))):
    row = await editable_syllabus(syllabus_id)
    node = find_node(row["units"], subtopic_id)
    if not node or "parent_topic_id" not in node:
        not_found("Subtopic not found.")
    data = clean_payload(payload)
    validate_title(data)
    node.update(data)
    node["updated_by"] = user["id"]
    node["updated_at"] = now_iso()
    await save_units(syllabus_id, row, row["units"], user["id"])
    return {"syllabus": await enrich_syllabus(await syllabus_or_404(syllabus_id))}


@router.patch("/{syllabus_id}/subtopics/{subtopic_id}/status")
async def subtopic_status(syllabus_id: str, subtopic_id: str, payload: NodeStatusPayload,
                          user=Depends(require_roles("super_admin"))):
    return await node_status(syllabus_id, subtopic_id, "subtopic", payload, user)

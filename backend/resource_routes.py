"""Authorized Learning Resources APIs."""
import logging
import uuid
from datetime import datetime, timezone
from typing import Literal
from urllib.parse import urlparse

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from pymongo.errors import DuplicateKeyError

from auth_core import get_current_user, require_roles
from db import db
from resource_service import (
    academic_options, authorized_resource_query, combine_query, enrich_resource,
    faculty_allocation_ids, resource_detail, valid_allocation,
)
from resource_storage import file_exists, remove_file, store_upload, safe_original_name, resolve_storage_key

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/learning-resources", tags=["Learning resources"])
RESOURCE_TYPES = {
    "digital_library", "study_material", "lecture_notes", "reference_document",
    "presentation", "image", "question_resource", "practical_manual", "assignment",
    "external_link", "video_link",
}
AUDIENCES = {"student", "faculty"}
SORT_FIELDS = {"created_at", "updated_at", "title", "published_at"}


class ResourcePayload(BaseModel):
    title: str = Field(min_length=2, max_length=180)
    description: str = Field(default="", max_length=5000)
    resource_type: str
    category_id: str | None = None
    allocation_id: str | None = None
    audience: list[Literal["student", "faculty"]] = Field(default_factory=lambda: ["student", "faculty"])
    link_url: str | None = Field(default=None, max_length=2000)


class CategoryPayload(BaseModel):
    name: str = Field(min_length=2, max_length=100)
    description: str = Field(default="", max_length=500)


class CategoryUpdatePayload(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=100)
    description: str | None = Field(default=None, max_length=500)
    status: Literal["active", "archived"] | None = None


def fail(status, code, message):
    raise HTTPException(status_code=status, detail={"code": code, "message": message})


def now_iso():
    return datetime.now(timezone.utc).isoformat()


async def learning_user(user=Depends(get_current_user)):
    role = user.get("active_role")
    if role not in {"super_admin", "faculty", "student"}:
        fail(403, "ACCESS_DENIED", "Your workspace cannot access Learning Resources.")
    if role == "student" and user.get("status") != "approved":
        fail(403, "NOT_APPROVED", "Approved student registration is required to access learning resources.")
    return user


def normalized_url(value):
    if not value:
        return None
    parsed = urlparse(value.strip())
    if parsed.scheme not in {"https", "http"} or not parsed.netloc or parsed.username or parsed.password:
        return None
    return value.strip()


async def faculty_can_upload(user):
    profile = user.get("faculty_profile") or {}
    return "upload_study_materials" in profile.get("permissions", [])


async def validate_category(category_id):
    if not category_id:
        return None
    category = await db.resource_categories.find_one(
        {"id": category_id, "status": "active"}, {"_id": 0})
    if not category:
        fail(422, "INVALID_CATEGORY", "Select an active resource category.")
    return category


async def reject_duplicate(field, value, allocation_id, exclude_ids=()):
    if not value:
        return
    query = {
        field: value, "allocation_id": allocation_id,
        "status": {"$in": ["draft", "published"]},
    }
    if exclude_ids:
        query["id"] = {"$nin": list(exclude_ids)}
    if await db.learning_resources.find_one(query, {"_id": 0}):
        fail(409, "DUPLICATE_RESOURCE",
             "An active resource with the same link or file content already exists for this offering.")


async def validate_payload(payload, user, is_file=False):
    role = user["active_role"]
    if len(payload.title.strip()) < 2:
        fail(422, "INVALID_TITLE", "A resource title must contain at least two non-space characters.")
    if payload.resource_type not in RESOURCE_TYPES:
        fail(422, "INVALID_RESOURCE_TYPE", "Choose a supported resource type.")
    if len(set(payload.audience)) != len(payload.audience) or not payload.audience:
        fail(422, "INVALID_AUDIENCE", "Choose at least one valid audience.")
    await validate_category(payload.category_id)

    context = None
    if payload.allocation_id:
        context = await valid_allocation(payload.allocation_id)
        if not context:
            fail(422, "INVALID_ALLOCATION", "The selected subject allocation is not active or has invalid academic references.")
    if role == "faculty":
        if not await faculty_can_upload(user):
            fail(403, "UPLOAD_NOT_PERMITTED", "Your faculty account is not permitted to upload learning resources.")
        permitted = await faculty_allocation_ids(user)
        if not context or payload.allocation_id not in permitted:
            fail(403, "ALLOCATION_NOT_ASSIGNED", "Faculty uploads must be associated with an active assigned subject.")
    link_url = normalized_url(payload.link_url)
    if payload.resource_type in {"external_link", "video_link"}:
        if not link_url:
            fail(422, "INVALID_RESOURCE_URL", "Provide a valid HTTP or HTTPS resource URL.")
        if is_file:
            fail(422, "INVALID_RESOURCE_TYPE", "External resources must be saved as links, not file uploads.")
    elif link_url:
        fail(422, "INVALID_RESOURCE_URL", "Only external link resource types may include a URL.")
    return context, link_url


def resource_record(payload, user, context, category, file_data=None, link_url=None, existing=None):
    now = now_iso()
    record = {
        **(existing or {}),
        "id": (existing or {}).get("id") or str(uuid.uuid4()),
        "resource_family_id": (existing or {}).get("resource_family_id") or str(uuid.uuid4()),
        "version": (existing or {}).get("version", 1),
        "title": payload.title.strip(),
        "description": payload.description.strip(),
        "resource_type": payload.resource_type,
        "category_id": payload.category_id,
        "allocation_id": payload.allocation_id,
        "programme_id": context["programme"]["id"] if context else None,
        "academic_year_id": context["academic_year"]["id"] if context else None,
        "batch_id": context["batch"]["id"] if context else None,
        "semester_id": context["semester"]["id"] if context else None,
        "subject_id": context["subject"]["id"] if context else None,
        "academic_context": ({
            "programme_name": context["programme"]["name"],
            "academic_year_name": context["academic_year"]["name"],
            "batch_name": context["batch"].get("name") or context["batch"]["code"],
            "batch_code": context["batch"]["code"],
            "semester_name": context["semester"]["name"],
            "semester_number": context["semester"]["number"],
            "subject_name": context["subject"]["name"],
            "subject_code": context["subject"]["code"],
        } if context else None),
        "audience": list(payload.audience),
        "link_url": link_url,
        "file_name": file_data["file_name"] if file_data else (existing or {}).get("file_name"),
        "file_size": file_data["file_size"] if file_data else (existing or {}).get("file_size"),
        "mime_type": file_data["mime_type"] if file_data else (existing or {}).get("mime_type"),
        "storage_key": file_data["storage_key"] if file_data else (existing or {}).get("storage_key"),
        "sha256": file_data["sha256"] if file_data else (existing or {}).get("sha256"),
        "status": "draft",
        "uploaded_by": user.get("full_name", user["id"]),
        "created_by": user["id"],
        "created_at": (existing or {}).get("created_at") or now,
        "updated_at": now,
        "published_at": None,
        "archived_at": None,
        "archived_by": None,
        "replaces_resource_id": (existing or {}).get("replaces_resource_id"),
    }
    if category:
        record["category_name"] = category["name"]
    return record


async def persist_resource(record, file_data=None):
    try:
        await db.learning_resources.insert_one(record)
    except Exception as exc:
        if file_data:
            try:
                remove_file(file_data["storage_key"])
            except OSError:
                logger.exception("Orphaned resource upload cleanup failed")
        logger.exception("Resource metadata persistence failed")
        fail(503, "RESOURCE_PERSISTENCE_FAILED", "The resource could not be saved. Any uploaded file was scheduled for cleanup.")
    return record


async def public_resource(row, user):
    category = None
    if row.get("category_id"):
        category = await db.resource_categories.find_one(
            {"id": row["category_id"]}, {"_id": 0})
    result = enrich_resource(row, category)
    if user["active_role"] == "student":
        result["uploaded_by"] = "CDOE Learning Resources"
        for field in ("created_by", "published_by", "archived_by"):
            result.pop(field, None)
    return result


@router.get("/meta")
async def meta(user=Depends(learning_user)):
    categories = await db.resource_categories.find(
        {"status": "active"}, {"_id": 0}).sort("name", 1).to_list(500)
    return {
        "categories": categories,
        "allocations": await academic_options(user),
        "resource_types": sorted(RESOURCE_TYPES),
        "max_upload_bytes": 20 * 1024 * 1024,
        "can_upload": user["active_role"] == "super_admin" or (
            user["active_role"] == "faculty" and await faculty_can_upload(user)),
        "can_manage": user["active_role"] == "super_admin",
        "can_archive": user["active_role"] == "super_admin",
    }


@router.get("/summary")
async def summary(user=Depends(learning_user)):
    scope = await authorized_resource_query(user)
    published = combine_query(scope, {"status": "published"})
    studies = combine_query(published, {"resource_type": {"$nin": ["digital_library", "reference_document"]}})
    library = combine_query(published, {"resource_type": {"$in": ["digital_library", "reference_document"]}})
    drafts = combine_query(scope, {"status": "draft"})
    return {
        "total_published": await db.learning_resources.count_documents(published),
        "study_materials": await db.learning_resources.count_documents(studies),
        "digital_library_items": await db.learning_resources.count_documents(library),
        "drafts": await db.learning_resources.count_documents(drafts)
            if user["active_role"] == "super_admin" else None,
    }


@router.get("")
async def list_resources(
    tab: str = "all", search: str = "", resource_type: str | None = None,
    category_id: str | None = None, programme_id: str | None = None,
    academic_year_id: str | None = None, batch_id: str | None = None,
    semester_id: str | None = None, subject_id: str | None = None,
    allocation_id: str | None = None, status_filter: str | None = None,
    page: int = Query(1, ge=1), page_size: int = Query(20, ge=1, le=100),
    sort_by: str = "created_at", sort_order: Literal["asc", "desc"] = "desc",
    user=Depends(learning_user),
):
    if status_filter and user["active_role"] != "super_admin":
        fail(403, "STATUS_FILTER_NOT_PERMITTED", "Only administrators can filter by publication status.")
    if sort_by not in SORT_FIELDS:
        fail(422, "INVALID_SORT", "Choose a supported resource sort field.")
    filters = locals()
    query = await authorized_resource_query(user, filters)
    total = await db.learning_resources.count_documents(query)
    direction = -1 if sort_order == "desc" else 1
    rows = await db.learning_resources.find(query, {"_id": 0}).sort(
        [(sort_by, direction), ("id", 1)]
    ).skip((page - 1) * page_size).limit(page_size).to_list(page_size)
    return {
        "resources": [await public_resource(row, user) for row in rows],
        "pagination": {
            "page": page, "page_size": page_size, "total": total,
            "pages": max(1, (total + page_size - 1) // page_size),
        },
    }


@router.get("/categories")
async def list_categories(include_archived: bool = False,
                          user=Depends(learning_user)):
    query = {} if include_archived and user["active_role"] == "super_admin" else {"status": "active"}
    return {"categories": await db.resource_categories.find(
        query, {"_id": 0}).sort("name", 1).to_list(500)}


@router.post("/categories", status_code=201)
async def create_category(payload: CategoryPayload,
                          user=Depends(require_roles("super_admin"))):
    name = payload.name.strip()
    if len(name) < 2:
        fail(422, "INVALID_CATEGORY_NAME", "A category name must contain at least two non-space characters.")
    name_key = name.casefold()
    record = {
        "id": str(uuid.uuid4()), "name": name, "name_key": name_key,
        "description": payload.description.strip(), "status": "active",
        "created_by": user["id"], "created_at": now_iso(), "updated_at": now_iso(),
    }
    try:
        await db.resource_categories.insert_one(record)
    except DuplicateKeyError:
        fail(409, "CATEGORY_EXISTS", "A resource category with this name already exists.")
    return {"category": {key: value for key, value in record.items() if key != "_id"}}


@router.patch("/categories/{category_id}")
async def update_category(category_id: str, payload: CategoryUpdatePayload,
                          user=Depends(require_roles("super_admin"))):
    category = await db.resource_categories.find_one({"id": category_id}, {"_id": 0})
    if not category:
        fail(404, "NOT_FOUND", "Resource category not found.")
    changes = payload.model_dump(exclude_unset=True)
    if not changes:
        fail(422, "EMPTY_UPDATE", "Provide at least one category field to update.")
    if "name" in changes:
        changes["name"] = changes["name"].strip()
        if len(changes["name"]) < 2:
            fail(422, "INVALID_CATEGORY_NAME", "A category name must contain at least two non-space characters.")
        changes["name_key"] = changes["name"].casefold()
    changes["updated_at"] = now_iso()
    try:
        await db.resource_categories.update_one({"id": category_id}, {"$set": changes})
    except DuplicateKeyError:
        fail(409, "CATEGORY_EXISTS", "A resource category with this name already exists.")
    return {"category": await db.resource_categories.find_one({"id": category_id}, {"_id": 0})}


@router.post("", status_code=201)
async def create_external_resource(payload: ResourcePayload,
                                   user=Depends(require_roles("super_admin", "faculty"))):
    if payload.resource_type not in {"external_link", "video_link"}:
        fail(422, "FILE_REQUIRED", "Upload a file for file-based resource types.")
    context, link_url = await validate_payload(payload, user)
    category = await validate_category(payload.category_id)
    await reject_duplicate("link_url", link_url, payload.allocation_id)
    record = resource_record(payload, user, context, category, link_url=link_url)
    await persist_resource(record)
    return {"resource": await public_resource(record, user)}


@router.post("/upload", status_code=201)
async def upload_resource(
    title: str = Form(..., min_length=2, max_length=180),
    description: str = Form(""),
    resource_type: str = Form(...),
    category_id: str | None = Form(None),
    allocation_id: str | None = Form(None),
    audience: str = Form("student,faculty"),
    file: UploadFile = File(...),
    user=Depends(require_roles("super_admin", "faculty")),
):
    payload = ResourcePayload(
        title=title, description=description, resource_type=resource_type,
        category_id=category_id or None, allocation_id=allocation_id or None,
        audience=[value.strip() for value in audience.split(",") if value.strip()],
    )
    context, _ = await validate_payload(payload, user, is_file=True)
    category = await validate_category(payload.category_id)
    file_data = await store_upload(file)
    try:
        await reject_duplicate("sha256", file_data["sha256"], payload.allocation_id)
    except Exception:
        try:
            remove_file(file_data["storage_key"])
        except OSError:
            logger.exception("Duplicate resource upload cleanup failed")
        raise
    if payload.resource_type in {"external_link", "video_link"}:
        remove_file(file_data["storage_key"])
        fail(422, "INVALID_RESOURCE_TYPE", "External resources must be saved as links, not file uploads.")
    record = resource_record(payload, user, context, category, file_data=file_data)
    await persist_resource(record, file_data=file_data)
    return {"resource": await public_resource(record, user)}


@router.get("/{resource_id}")
async def get_resource(resource_id: str,
                       user=Depends(learning_user)):
    resource = await resource_detail(resource_id, user)
    if not resource:
        fail(404, "NOT_FOUND", "Resource not found.")
    return {"resource": await public_resource(resource, user)}


@router.put("/{resource_id}")
async def update_resource(resource_id: str, payload: ResourcePayload,
                          user=Depends(require_roles("super_admin", "faculty"))):
    existing = await db.learning_resources.find_one({"id": resource_id}, {"_id": 0})
    if not existing:
        fail(404, "NOT_FOUND", "Resource not found.")
    if existing["status"] != "draft":
        fail(409, "DRAFT_ONLY", "Only draft resources can be edited. Create a replacement version for published resources.")
    if payload.resource_type != existing["resource_type"]:
        fail(422, "RESOURCE_TYPE_IMMUTABLE", "Create a new draft to change the resource type.")
    if user["active_role"] == "faculty" and existing["created_by"] != user["id"]:
        fail(403, "NOT_RESOURCE_OWNER", "Faculty can edit only their own drafts.")
    context, link_url = await validate_payload(payload, user)
    category = await validate_category(payload.category_id)
    await reject_duplicate("link_url", link_url, payload.allocation_id, [resource_id])
    changes = resource_record(payload, user, context, category, link_url=link_url, existing=existing)
    changes.pop("id", None)
    await db.learning_resources.update_one({"id": resource_id}, {"$set": changes})
    updated = await db.learning_resources.find_one({"id": resource_id}, {"_id": 0})
    return {"resource": await public_resource(updated, user)}


@router.post("/{resource_id}/replace", status_code=201)
async def replace_resource(
    resource_id: str,
    title: str = Form(..., min_length=2, max_length=180),
    description: str = Form(""),
    resource_type: str = Form(...),
    category_id: str | None = Form(None),
    audience: str = Form("student,faculty"),
    file: UploadFile = File(...),
    user=Depends(require_roles("super_admin")),
):
    previous = await db.learning_resources.find_one(
        {"id": resource_id, "status": "published"}, {"_id": 0})
    if not previous:
        fail(404, "PUBLISHED_RESOURCE_NOT_FOUND", "Published resource not found.")
    if not previous.get("storage_key"):
        fail(409, "NOT_A_FILE", "Only published file resources can be replaced with an upload.")
    payload = ResourcePayload(
        title=title, description=description, resource_type=resource_type,
        category_id=category_id or None, allocation_id=previous.get("allocation_id"),
        audience=[value.strip() for value in audience.split(",") if value.strip()],
    )
    context, _ = await validate_payload(payload, user, is_file=True)
    category = await validate_category(payload.category_id)
    file_data = await store_upload(file)
    try:
        await reject_duplicate("sha256", file_data["sha256"], payload.allocation_id, [resource_id])
    except Exception:
        try:
            remove_file(file_data["storage_key"])
        except OSError:
            logger.exception("Duplicate replacement upload cleanup failed")
        raise
    if payload.resource_type in {"external_link", "video_link"}:
        remove_file(file_data["storage_key"])
        fail(422, "INVALID_RESOURCE_TYPE", "External resources must be saved as links, not file uploads.")
    record = resource_record(payload, user, context, category, file_data=file_data)
    record["resource_family_id"] = previous.get("resource_family_id", previous["id"])
    record["version"] = int(previous.get("version", 1)) + 1
    record["replaces_resource_id"] = previous["id"]
    await persist_resource(record, file_data=file_data)
    return {"resource": await public_resource(record, user)}


@router.post("/{resource_id}/publish")
async def publish_resource(resource_id: str, user=Depends(require_roles("super_admin"))):
    resource = await db.learning_resources.find_one(
        {"id": resource_id, "status": "draft"}, {"_id": 0})
    if not resource:
        fail(404, "DRAFT_NOT_FOUND", "Draft resource not found.")
    if not resource.get("storage_key") and not resource.get("link_url"):
        fail(422, "RESOURCE_TARGET_REQUIRED", "Add a file or external link before publishing.")
    if resource.get("replaces_resource_id"):
        replaced = await db.learning_resources.find_one(
            {"id": resource["replaces_resource_id"], "status": "published"}, {"_id": 0})
        if not replaced:
            fail(409, "REPLACEMENT_CONFLICT", "The resource being replaced is no longer published.")
        now = now_iso()
        publish_result = await db.learning_resources.update_one(
            {"id": resource["id"], "status": "draft"},
            {"$set": {"status": "published", "published_at": now,
                      "published_by": user["id"], "updated_at": now}})
        if not publish_result.matched_count:
            fail(409, "INVALID_TRANSITION", "The draft changed before it could be published.")
        try:
            archive_result = await db.learning_resources.update_one(
                {"id": replaced["id"], "status": "published"},
                {"$set": {"status": "archived", "archived_at": now,
                          "archived_by": user["id"], "updated_at": now,
                          "replaced_by_resource_id": resource["id"]}})
        except Exception as exc:
            logger.exception("Could not archive the replaced resource")
            rollback = await db.learning_resources.update_one(
                {"id": resource["id"], "status": "published"},
                {"$set": {"status": "draft", "published_at": None,
                          "published_by": None, "updated_at": now_iso()}})
            if not rollback.matched_count:
                logger.error("Replacement publication rollback did not match resource %s", resource["id"])
            fail(503, "REPLACEMENT_TRANSITION_FAILED", "The replacement could not be completed. Reload the resource list.")
        if not archive_result.matched_count:
            rollback = await db.learning_resources.update_one(
                {"id": resource["id"], "status": "published"},
                {"$set": {"status": "draft", "published_at": None,
                          "published_by": None, "updated_at": now_iso()}})
            if not rollback.matched_count:
                logger.error("Replacement publication rollback did not match resource %s", resource["id"])
            fail(409, "REPLACEMENT_CONFLICT", "The previous resource changed. The replacement remains a draft.")
    else:
        await db.learning_resources.update_one(
            {"id": resource_id, "status": "draft"},
            {"$set": {"status": "published", "published_at": now_iso(),
                      "published_by": user["id"], "updated_at": now_iso()}})
    return {"resource": await public_resource(await db.learning_resources.find_one(
        {"id": resource_id}, {"_id": 0}), user)}


@router.post("/{resource_id}/archive")
async def archive_resource(resource_id: str, user=Depends(require_roles("super_admin"))):
    result = await db.learning_resources.update_one(
        {"id": resource_id, "status": "published"},
        {"$set": {"status": "archived", "archived_at": now_iso(),
                  "archived_by": user["id"], "updated_at": now_iso()}})
    if not result.matched_count:
        fail(409, "INVALID_TRANSITION", "Only published resources can be archived.")
    return {"resource": await public_resource(await db.learning_resources.find_one(
        {"id": resource_id}, {"_id": 0}), user)}


@router.post("/{resource_id}/restore")
async def restore_resource(resource_id: str, user=Depends(require_roles("super_admin"))):
    resource = await db.learning_resources.find_one(
        {"id": resource_id, "status": "archived"}, {"_id": 0})
    if not resource:
        fail(409, "INVALID_TRANSITION", "Only archived resources can be restored.")
    siblings = await db.learning_resources.find({
        "resource_family_id": resource.get("resource_family_id"),
        "status": "published",
    }, {"_id": 0}).to_list(1000)
    if siblings:
        fail(409, "VERSION_ALREADY_PUBLISHED", "Another version in this resource family is already published.")
    result = await db.learning_resources.update_one(
        {"id": resource_id, "status": "archived"},
        {"$set": {"status": "published", "archived_at": None, "archived_by": None,
                  "updated_at": now_iso()}})
    if not result.matched_count:
        fail(409, "INVALID_TRANSITION", "The resource status changed. Reload and retry.")
    return {"resource": await public_resource(await db.learning_resources.find_one(
        {"id": resource_id}, {"_id": 0}), user)}


@router.get("/{resource_id}/download")
async def download_resource(resource_id: str,
                            user=Depends(learning_user)):
    resource = await resource_detail(resource_id, user)
    if not resource:
        fail(404, "NOT_FOUND", "Resource not found.")
    storage_key = resource.get("storage_key")
    if not storage_key:
        fail(409, "NOT_A_FILE", "This resource is an external link and has no downloadable file.")
    path = resolve_storage_key(storage_key)
    if not file_exists(storage_key):
        fail(404, "RESOURCE_FILE_NOT_FOUND", "The resource file is missing from storage.")
    return FileResponse(
        path, media_type="application/octet-stream",
        filename=safe_original_name(resource.get("file_name")),
        headers={"X-Content-Type-Options": "nosniff"},
    )

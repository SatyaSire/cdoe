"""Learning resource visibility, academic references, and query helpers."""
import re

from db import db


def escape_search(value):
    return re.escape((value or "").strip()) if value else ""


async def valid_allocation(allocation_id):
    if not allocation_id:
        return None
    allocation = await db.subject_allocations.find_one(
        {"id": allocation_id, "status": "active"}, {"_id": 0})
    if not allocation:
        return False
    programme_id = allocation.get("programme_id")
    references = {
        "programme": await db.programmes.find_one(
            {"id": programme_id, "status": {"$ne": "archived"}}, {"_id": 0}),
        "academic_year": await db.academic_years.find_one(
            {"id": allocation.get("academic_year_id"), "programme_id": programme_id,
             "status": {"$ne": "archived"}}, {"_id": 0}),
        "batch": await db.batches.find_one(
            {"id": allocation.get("batch_id"), "programme_id": programme_id,
             "academic_year_id": allocation.get("academic_year_id"),
             "status": {"$ne": "archived"}}, {"_id": 0}),
        "semester": await db.semesters.find_one(
            {"id": allocation.get("semester_id"), "programme_id": programme_id,
             "batch_id": allocation.get("batch_id"),
             "status": {"$ne": "archived"}}, {"_id": 0}),
        "subject": await db.subjects.find_one(
            {"id": allocation.get("subject_id"), "programme_id": programme_id,
             "status": {"$ne": "archived"}}, {"_id": 0}),
    }
    if not all(references.values()):
        return False
    return {
        "allocation": allocation,
        "programme": references["programme"],
        "academic_year": references["academic_year"],
        "batch": references["batch"],
        "semester": references["semester"],
        "subject": references["subject"],
    }


async def faculty_allocation_ids(user):
    profile = user.get("faculty_profile") or {}
    assignments = profile.get("assignments") or profile.get("assigned_subjects") or []
    allocation_ids = {
        row.get("allocation_id") for row in assignments
        if row.get("status", "active") == "active" and row.get("allocation_id")
    }
    if not allocation_ids:
        return set()
    rows = await db.subject_allocations.find(
        {"id": {"$in": list(allocation_ids)}, "status": "active"}, {"_id": 0}
    ).to_list(len(allocation_ids))
    return {row["id"] for row in rows}


async def student_allocation_ids(user):
    academic = user.get("academic") or {}
    enrollment = academic.get("enrollment") or {}
    codes = {
        row.get("code") for row in enrollment.get("enrolled_subjects", [])
        if row.get("code")
    }
    if not codes:
        return set()
    programme = await db.programmes.find_one(
        {"code": academic.get("programme"), "status": {"$ne": "archived"}}, {"_id": 0})
    if not programme:
        return set()
    batch = await db.batches.find_one(
        {"code": academic.get("batch"), "programme_id": programme["id"],
         "status": {"$ne": "archived"}}, {"_id": 0})
    if not batch:
        return set()
    semester = await db.semesters.find_one(
        {"number": academic.get("semester"), "batch_id": batch["id"],
         "programme_id": programme["id"], "status": {"$ne": "archived"}}, {"_id": 0})
    if not semester:
        return set()
    subjects = await db.subjects.find(
        {"programme_id": programme["id"], "code": {"$in": list(codes)},
         "status": {"$ne": "archived"}}, {"_id": 0}).to_list(len(codes))
    subject_ids = [row["id"] for row in subjects]
    if not subject_ids:
        return set()
    allocations = await db.subject_allocations.find({
        "programme_id": programme["id"], "batch_id": batch["id"],
        "semester_id": semester["id"], "subject_id": {"$in": subject_ids},
        "status": "active",
    }, {"_id": 0}).to_list(len(subject_ids))
    return {row["id"] for row in allocations}


async def resource_scope_query(user):
    role = user.get("active_role")
    if role == "super_admin":
        return {}
    if role == "faculty":
        allocation_ids = list(await faculty_allocation_ids(user))
        return {"$or": [
            {"status": "published", "audience": {"$in": ["faculty", "both"]},
             "$or": [{"allocation_id": None}, {"allocation_id": {"$in": allocation_ids}}]},
            {"status": "published", "created_by": user["id"],
             "$or": [{"allocation_id": None}, {"allocation_id": {"$in": allocation_ids}}]},
            {"status": "draft", "created_by": user["id"]},
        ]}
    if role == "student":
        allocation_ids = list(await student_allocation_ids(user))
        return {
            "status": "published",
            "audience": {"$in": ["student", "both"]},
            "$or": [{"allocation_id": None}, {"allocation_id": {"$in": allocation_ids}}],
        }
    return {"id": "__forbidden__"}


def combine_query(*parts):
    clauses = [part for part in parts if part]
    return clauses[0] if len(clauses) == 1 else {"$and": clauses}


async def authorized_resource_query(user, filters=None):
    filters = filters or {}
    scope = await resource_scope_query(user)
    clauses = [scope]
    if filters.get("status_filter"):
        clauses.append({"status": filters["status_filter"]})
    if filters.get("resource_type"):
        clauses.append({"resource_type": filters["resource_type"]})
    if filters.get("category_id"):
        clauses.append({"category_id": filters["category_id"]})
    for field in ("programme_id", "academic_year_id", "batch_id", "semester_id",
                  "subject_id", "allocation_id"):
        if filters.get(field):
            clauses.append({field: filters[field]})
    search = escape_search(filters.get("search"))
    if search:
        clauses.append({"$or": [
            {"title": {"$regex": search, "$options": "i"}},
            {"description": {"$regex": search, "$options": "i"}},
            {"file_name": {"$regex": search, "$options": "i"}},
        ]})
    tab = filters.get("tab")
    if tab == "digital-library":
        clauses.append({"resource_type": {"$in": ["digital_library", "reference_document"]}})
    elif tab == "study-materials":
        clauses.append({"resource_type": {"$nin": ["digital_library", "reference_document"]}})
    elif tab == "my-uploads":
        clauses.append({"created_by": user["id"]})
    elif tab == "archived":
        clauses.append({"status": "archived"})
    elif tab not in {None, "", "all", "categories"}:
        clauses.append({"id": "__no_resource_tab__"})
    return combine_query(*clauses)


async def resource_detail(resource_id, user):
    query = await authorized_resource_query(user)
    return await db.learning_resources.find_one(
        combine_query(query, {"id": resource_id}), {"_id": 0})


async def academic_options(user):
    role = user.get("active_role")
    if role == "super_admin":
        allocation_ids = None
    elif role == "faculty":
        allocation_ids = list(await faculty_allocation_ids(user))
    elif role == "student":
        allocation_ids = list(await student_allocation_ids(user))
    else:
        allocation_ids = []
    query = {"status": "active"}
    if allocation_ids is not None:
        query["id"] = {"$in": allocation_ids}
    allocations = await db.subject_allocations.find(query, {"_id": 0}).sort(
        [("programme_id", 1), ("academic_year_id", 1), ("batch_id", 1),
         ("semester_id", 1), ("subject_id", 1)]
    ).to_list(1000)
    options = []
    for allocation in allocations:
        context = await valid_allocation(allocation["id"])
        if context:
            options.append({
                "id": allocation["id"],
                "programme_id": context["programme"]["id"],
                "programme_name": context["programme"]["name"],
                "academic_year_id": context["academic_year"]["id"],
                "academic_year_name": context["academic_year"]["name"],
                "batch_id": context["batch"]["id"],
                "batch_name": context["batch"].get("name") or context["batch"]["code"],
                "batch_code": context["batch"]["code"],
                "semester_id": context["semester"]["id"],
                "semester_name": context["semester"]["name"],
                "semester_number": context["semester"]["number"],
                "subject_id": context["subject"]["id"],
                "subject_name": context["subject"]["name"],
                "subject_code": context["subject"]["code"],
            })
    return options


def enrich_resource(resource, category=None):
    result = {key: value for key, value in resource.items() if key != "_id"}
    result.pop("storage_key", None)
    result.pop("sha256", None)
    result.pop("demo_seed", None)
    if category:
        result["category"] = {"id": category["id"], "name": category["name"]}
    else:
        result["category"] = None
    return result

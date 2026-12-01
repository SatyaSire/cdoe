"""Mongo-backed syllabus versions and their embedded academic hierarchy."""
from datetime import datetime, timezone

from db import db


def now_iso():
    return datetime.now(timezone.utc).isoformat()


def clean(value):
    return " ".join(str(value or "").strip().split())


def find_node(items, node_id):
    for item in items:
        if item.get("id") == node_id:
            return item
        for key in ("chapters", "topics", "subtopics"):
            found = find_node(item.get(key, []), node_id)
            if found:
                return found
    return None


def find_parent(items, parent_id, child_key):
    for item in items:
        if item.get("id") == parent_id:
            return item if child_key in item else None
        for key in ("chapters", "topics", "subtopics"):
            found = find_parent(item.get(key, []), parent_id, child_key)
            if found:
                return found
    return None


def find_parent_path(items, parent_id, child_key, ancestors=None):
    ancestors = ancestors or []
    for item in items:
        if item.get("id") == parent_id:
            return (item, ancestors) if child_key in item else (None, [])
        for key in ("chapters", "topics", "subtopics"):
            found, path = find_parent_path(item.get(key, []), parent_id, child_key, [*ancestors, item])
            if found:
                return found, path
    return None, []


def hierarchy_metrics(syllabus):
    units = [row for row in syllabus.get("units", []) if row.get("status", "active") == "active"]
    chapters = [chapter for unit in units for chapter in unit.get("chapters", [])
                if chapter.get("status", "active") == "active"]
    topics = [topic for chapter in chapters for topic in chapter.get("topics", [])
              if topic.get("status", "active") == "active"]
    subtopics = [subtopic for topic in topics for subtopic in topic.get("subtopics", [])
                 if subtopic.get("status", "active") == "active"]
    required_fields = {
        "unit": ("title", "description", "learning_objectives", "estimated_teaching_hours"),
        "chapter": ("title", "description", "learning_objectives", "estimated_teaching_hours"),
        "topic": ("title", "description", "learning_objectives", "estimated_teaching_hours"),
        "subtopic": ("title", "description"),
    }
    configured = 0
    possible = 0
    total_hours = 0
    entities = (
        [(entity, "unit") for entity in units]
        + [(entity, "chapter") for entity in chapters]
        + [(entity, "topic") for entity in topics]
        + [(entity, "subtopic") for entity in subtopics]
    )
    for entity, kind in entities:
        for field in required_fields[kind]:
            possible += 1
            value = entity.get(field)
            if isinstance(value, (int, float)):
                is_configured = value >= 0
            elif isinstance(value, list):
                is_configured = any(clean(item) for item in value)
            else:
                is_configured = bool(clean(value))
            if is_configured:
                configured += 1
        if kind in {"unit", "chapter"}:
            child_key = "chapters" if kind == "unit" else "topics"
            active_children = [row for row in entity.get(child_key, [])
                               if row.get("status", "active") == "active"]
            possible += 1
            configured += bool(active_children)
    for entity in [*units, *chapters, *topics]:
        total_hours += entity.get("estimated_teaching_hours", 0) or 0
    return {
        "total_units": len(units),
        "total_chapters": len(chapters),
        "total_topics": len(topics),
        "total_subtopics": len(subtopics),
        "estimated_teaching_hours": total_hours,
        "structural_completion_percentage": round(configured * 100 / possible) if possible else 0,
    }


async def enrich_syllabus(row):
    row.pop("demo_seed", None)
    allocation = await db.subject_allocations.find_one(
        {"id": row["allocation_id"]}, {"_id": 0})
    if allocation:
        row["allocation"] = allocation
        row["subject"] = await db.subjects.find_one(
            {"id": allocation["subject_id"]}, {"_id": 0})
        row["programme"] = await db.programmes.find_one(
            {"id": allocation["programme_id"]}, {"_id": 0, "name": 1, "code": 1, "short_name": 1})
        row["academic_year"] = await db.academic_years.find_one(
            {"id": allocation["academic_year_id"]}, {"_id": 0, "name": 1})
        row["batch"] = await db.batches.find_one(
            {"id": allocation["batch_id"]}, {"_id": 0, "name": 1, "code": 1})
        row["semester"] = await db.semesters.find_one(
            {"id": allocation["semester_id"]}, {"_id": 0, "name": 1, "number": 1})
    row["created_by_name"] = await user_name(row.get("created_by"))
    row["updated_by_name"] = await user_name(row.get("updated_by"))
    row.update(hierarchy_metrics(row))
    return row


async def user_name(user_id):
    if not user_id:
        return None
    user = await db.users.find_one({"id": user_id}, {"_id": 0, "full_name": 1})
    return user.get("full_name") if user else None


async def enrich_syllabuses(rows, allocations):
    allocation_by_id = {row["id"]: row for row in allocations}
    id_sets = {
        "subjects": {row["subject_id"] for row in allocations},
        "programmes": {row["programme_id"] for row in allocations},
        "academic_years": {row["academic_year_id"] for row in allocations},
        "batches": {row["batch_id"] for row in allocations},
        "semesters": {row["semester_id"] for row in allocations},
    }
    projection = {
        "subjects": {"code": 1, "name": 1, "short_name": 1},
        "programmes": {"name": 1, "code": 1, "short_name": 1},
        "academic_years": {"name": 1},
        "batches": {"name": 1, "code": 1},
        "semesters": {"name": 1, "number": 1},
    }
    records = {}
    for collection, ids in id_sets.items():
        records[collection] = {
            row["id"]: row async for row in db[collection].find(
                {"id": {"$in": list(ids)}}, {"_id": 0, "id": 1, **(projection[collection] or {})})
        } if ids else {}
    user_ids = {
        user_id for row in rows
        for user_id in (row.get("created_by"), row.get("updated_by"))
        if user_id
    }
    users = {
        row["id"]: row async for row in db.users.find(
            {"id": {"$in": list(user_ids)}}, {"_id": 0, "id": 1, "full_name": 1})
    } if user_ids else {}
    enriched = []
    for row in rows:
        allocation = allocation_by_id.get(row["allocation_id"])
        if not allocation:
            continue
        row.pop("demo_seed", None)
        row["allocation"] = allocation
        row["subject"] = records["subjects"].get(allocation["subject_id"])
        row["programme"] = records["programmes"].get(allocation["programme_id"])
        row["academic_year"] = records["academic_years"].get(allocation["academic_year_id"])
        row["batch"] = records["batches"].get(allocation["batch_id"])
        row["semester"] = records["semesters"].get(allocation["semester_id"])
        row["created_by_name"] = users.get(row.get("created_by"), {}).get("full_name")
        row["updated_by_name"] = users.get(row.get("updated_by"), {}).get("full_name")
        row.update(hierarchy_metrics(row))
        enriched.append(row)
    return enriched

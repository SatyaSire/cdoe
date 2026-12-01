"""Student and faculty read-only academic portal APIs."""
import asyncio
import re
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field
from pymongo.errors import DuplicateKeyError

from auth_core import get_current_user
from db import db
import academic_data as AC
from resource_service import faculty_allocation_ids, student_allocation_ids

router = APIRouter(prefix="/portal", tags=["Academic portal"])


class ContactUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    mobile: str | None = Field(default=None, min_length=4, max_length=32)
    country_code: str | None = Field(default=None, min_length=1, max_length=8)


def fail(status, code, message):
    raise HTTPException(status_code=status, detail={"code": code, "message": message})


async def portal_user(user=Depends(get_current_user)):
    role = user.get("active_role")
    if role not in {"student", "faculty"}:
        fail(403, "ACCESS_DENIED", "The academic portal is available to students and faculty.")
    if role == "student" and user.get("status") != "approved":
        fail(403, "NOT_APPROVED", "Approved student access is required.")
    return user


def profile_view(user):
    role = user.get("active_role")
    profile = {
        "role": role,
        "full_name": user.get("full_name"),
        "email": user.get("email"),
        "mobile": user.get("mobile"),
        "country_code": user.get("country_code"),
        "status": user.get("status"),
        "is_active": user.get("is_active"),
        "created_at": user.get("created_at"),
    }
    if role == "student":
        academic = user.get("academic") or {}
        profile.update({
            "reference_number": user.get("reference_number"),
            "date_of_birth": user.get("date_of_birth"),
            "gender": user.get("gender"),
            "programme": academic.get("programme"),
            "admission_year": academic.get("admission_year"),
            "batch": academic.get("batch"),
            "semester": academic.get("semester"),
        })
    elif role == "faculty":
        faculty = user.get("faculty_profile") or {}
        profile.update({
            "faculty_id": faculty.get("faculty_id"),
            "designation": faculty.get("designation"),
            "department": faculty.get("department"),
            "qualification": faculty.get("qualification"),
            "specialization": faculty.get("specialization"),
            "professional_experience": faculty.get("professional_experience"),
        })
    return {
        "profile": profile,
        "editable": {
            "mobile": user.get("mobile"),
            "country_code": user.get("country_code", "+91"),
        },
    }


async def require_profile_user(user=Depends(get_current_user)):
    if user.get("active_role") not in {"student", "faculty"}:
        fail(403, "ACCESS_DENIED", "The academic portal is available to students and faculty.")
    return user


@router.get("/profile")
async def get_portal_profile(user=Depends(require_profile_user)):
    return profile_view(user)


@router.patch("/profile/contact")
async def update_portal_contact(
        payload: ContactUpdate, user=Depends(require_profile_user)):
    if payload.mobile is None and payload.country_code is None:
        fail(422, "VALIDATION", "Provide a mobile number or country code to update.")
    country_code = payload.country_code or user.get("country_code", "+91")
    country = next((row for row in AC.COUNTRY_CODES if row["code"] == country_code), None)
    if not country:
        fail(422, "VALIDATION", "Select a valid country code.")
    mobile = (payload.mobile if payload.mobile is not None else user.get("mobile", "")).strip()
    digits = re.sub(r"\D", "", mobile)
    if len(digits) != country["digits"]:
        fail(422, "VALIDATION", f"Mobile number must be {country['digits']} digits for {country_code}.")
    duplicate = await db.users.find_one({
        "mobile_digits": digits, "id": {"$ne": user["id"]},
    }, {"_id": 0, "id": 1})
    if duplicate:
        fail(409, "DUPLICATE_MOBILE", "An account with this mobile number already exists.")

    updates = {
        "mobile": mobile,
        "mobile_digits": digits,
        "country_code": country_code,
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }
    try:
        result = await db.users.update_one({"id": user["id"]}, {"$set": updates})
    except DuplicateKeyError:
        fail(409, "DUPLICATE_MOBILE", "An account with this mobile number already exists.")
    if not result.matched_count:
        fail(404, "NOT_FOUND", "Your profile could not be found.")
    return profile_view({**user, **updates})


async def eligible_subjects(user):
    role = user.get("active_role")
    if role == "student":
        allocation_ids = await student_allocation_ids(user)
    else:
        allocation_ids = await faculty_allocation_ids(user)

    allocations = await db.subject_allocations.find(
        {"id": {"$in": sorted(allocation_ids)}, "status": "active"}, {"_id": 0}
    ).to_list(len(allocation_ids)) if allocation_ids else []
    programme_ids = {row.get("programme_id") for row in allocations if row.get("programme_id")}
    year_ids = {row.get("academic_year_id") for row in allocations if row.get("academic_year_id")}
    batch_ids = {row.get("batch_id") for row in allocations if row.get("batch_id")}
    semester_ids = {row.get("semester_id") for row in allocations if row.get("semester_id")}
    subject_ids = {row.get("subject_id") for row in allocations if row.get("subject_id")}

    async def lookup(collection, ids):
        if not ids:
            return []
        return await getattr(db, collection).find(
            {"id": {"$in": list(ids)}, "status": {"$ne": "archived"}}, {"_id": 0}
        ).to_list(len(ids))

    programmes, years, batches, semesters, academic_subjects = await asyncio.gather(
        lookup("programmes", programme_ids),
        lookup("academic_years", year_ids),
        lookup("batches", batch_ids),
        lookup("semesters", semester_ids),
        lookup("subjects", subject_ids),
    )
    programmes = {row["id"]: row for row in programmes}
    years = {row["id"]: row for row in years}
    batches = {row["id"]: row for row in batches}
    semesters = {row["id"]: row for row in semesters}
    academic_subjects = {row["id"]: row for row in academic_subjects}

    subjects = []
    contexts_by_code = {}
    for allocation in allocations:
        programme = programmes.get(allocation.get("programme_id"))
        year = years.get(allocation.get("academic_year_id"))
        batch = batches.get(allocation.get("batch_id"))
        semester = semesters.get(allocation.get("semester_id"))
        subject = academic_subjects.get(allocation.get("subject_id"))
        if not all((programme, year, batch, semester, subject)):
            continue
        if (year.get("programme_id") != programme["id"]
                or batch.get("programme_id") != programme["id"]
                or batch.get("academic_year_id") != year["id"]
                or semester.get("programme_id") != programme["id"]
                or semester.get("batch_id") != batch["id"]
                or subject.get("programme_id") != programme["id"]):
            continue
        row = {
            "allocation_id": allocation["id"],
            "classification": allocation.get("classification"),
            "credits": allocation.get("credits", subject.get("credits")),
            "programme": {
                "id": programme["id"],
                "name": programme["name"],
                "code": programme.get("code"),
            },
            "academic_year": {
                "id": year["id"],
                "name": year["name"],
            },
            "batch": {
                "id": batch["id"],
                "name": batch["name"],
                "code": batch.get("code"),
            },
            "semester": {
                "id": semester["id"],
                "name": semester["name"],
                "number": semester.get("number"),
            },
            "subject": {
                "id": subject["id"],
                "name": subject["name"],
                "code": subject["code"],
                "credits": subject.get("credits"),
            },
        }
        contexts_by_code[subject["code"]] = row
        if role == "faculty":
            profile = user.get("faculty_profile") or {}
            assignments = profile.get("assignments") or profile.get("assigned_subjects") or []
            assignment = next((
                item for item in assignments
                if item.get("allocation_id") == allocation["id"]
                and item.get("status", "active") == "active"
            ), None)
            if assignment:
                row["assignment"] = {
                    key: assignment[key]
                    for key in ("id", "assigned_at", "effective_from", "effective_to")
                    if key in assignment
                }
        subjects.append(row)
    if role == "student":
        academic = user.get("academic") or {}
        enrollment = academic.get("enrollment") or {}
        snapshot_subjects = enrollment.get("enrolled_subjects") or []
        if snapshot_subjects:
            subjects = []
            for snapshot in snapshot_subjects:
                context = contexts_by_code.get(snapshot.get("code"))
                if context:
                    if "classification" in snapshot:
                        context["classification"] = snapshot["classification"]
                    if "credits" in snapshot:
                        context["credits"] = snapshot["credits"]
                    for key in ("id", "name", "code", "credits"):
                        if key in snapshot:
                            context["subject"][key] = snapshot[key]
                    subjects.append(context)
                else:
                    subjects.append({
                        "allocation_id": None,
                        "classification": snapshot.get("classification"),
                        "credits": snapshot.get("credits"),
                        "programme": {"name": academic.get("programme")},
                        "academic_year": {"name": academic.get("admission_year")},
                        "batch": {"name": academic.get("batch")},
                        "semester": {"number": academic.get("semester")},
                        "subject": {
                            key: snapshot[key]
                            for key in ("id", "name", "code", "credits")
                            if key in snapshot
                        },
                    })
    return subjects


def public_nodes(nodes, child_key):
    result = []
    for node in nodes or []:
        if node.get("status", "active") != "active":
            continue
        item = {
            key: node[key]
            for key in ("id", "title", "description", "learning_objectives",
                        "estimated_teaching_hours")
            if key in node
        }
        next_child = {
            "units": "chapters",
            "chapters": "topics",
            "topics": "subtopics",
        }.get(child_key)
        if next_child:
            item[next_child] = public_nodes(node.get(next_child, []), next_child)
        result.append(item)
    return result


@router.get("/subjects")
async def list_portal_subjects(user=Depends(portal_user)):
    return {"subjects": await eligible_subjects(user)}


@router.get("/syllabuses")
async def list_portal_syllabuses(
        allocation_id: str | None = Query(default=None, min_length=1),
        user=Depends(portal_user)):
    subjects = await eligible_subjects(user)
    allocation_ids = {row["allocation_id"] for row in subjects}
    if allocation_id and allocation_id not in allocation_ids:
        fail(404, "NOT_FOUND", "No syllabus is available for that subject.")

    query = {
        "allocation_id": {"$in": [allocation_id] if allocation_id else list(allocation_ids)},
        "status": "published",
    }
    rows = await db.syllabuses.find(query, {"_id": 0}).sort(
        [("allocation_id", 1), ("version", -1)]
    ).to_list(1000)
    subjects_by_allocation = {row["allocation_id"]: row for row in subjects}
    syllabuses = []
    for row in rows:
        syllabuses.append({
            "id": row["id"],
            "title": row["title"],
            "version": row.get("version"),
            "published_at": row.get("published_at"),
            "effective_date": row.get("effective_date"),
            "subject": subjects_by_allocation[row["allocation_id"]],
            "units": public_nodes(row.get("units", []), "units"),
        })
    return {"syllabuses": syllabuses}

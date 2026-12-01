"""Mongo-backed subject catalogue, offering allocations and registration snapshots."""
import re
from datetime import datetime, timezone

from db import db
import academic_data as AC

PROGRAMME_ID = "programme-msc-cs-mu-cdoe"


def now_iso():
    return datetime.now(timezone.utc).isoformat()


def subject_id(code):
    return f"subject-{PROGRAMME_ID}-{str(code).lower()}"


def allocation_id(batch, semester, code):
    return f"allocation-{batch}-{semester}-{str(code).lower()}"


def group_id(batch, semester):
    return f"elective-group-{batch}-{semester}-general"


async def seed_subject_configuration():
    """Materialize the immutable legacy map without overwriting administrator edits."""
    now = now_iso()
    catalogue = {}
    for (_, _), config in AC.SUBJECT_CONFIG.items():
        for classification in ("compulsory", "electives"):
            for source in config[classification]:
                catalogue[source["code"]] = (source, classification)
    for code, (source, classification) in catalogue.items():
        category = ("project_dissertation" if "Project Work" in source["name"]
                    else "elective" if classification == "electives" else "compulsory")
        row = {
            "id": subject_id(code), "programme_id": PROGRAMME_ID,
            "code": code, "name": source["name"], "short_name": source["name"],
            "description": "", "category": category,
            "credits": source["credits"], "status": "active",
            "created_at": now, "updated_at": now, "is_seeded": True,
        }
        await db.subjects.update_one(
            {"programme_id": PROGRAMME_ID, "code": code},
            {"$setOnInsert": row}, upsert=True)

    for (batch_code, semester_number), config in AC.SUBJECT_CONFIG.items():
        batch = next(row for row in AC.ACADEMIC_STRUCTURE_SEED["batches"]
                     if row["code"] == batch_code)
        semester_id = f"semester-{batch_code}-{semester_number}"
        for key, classification in (("compulsory", "compulsory"), ("electives", "elective")):
            for source in config[key]:
                row = {
                    "id": allocation_id(batch_code, semester_number, source["code"]),
                    "programme_id": PROGRAMME_ID,
                    "academic_year_id": batch["academic_year_id"],
                    "batch_id": batch["id"], "semester_id": semester_id,
                    "subject_id": subject_id(source["code"]),
                    "classification": classification,
                    "credits": source["credits"], "status": "active",
                    "elective_group_id": group_id(batch_code, semester_number) if classification == "elective" else None,
                    "created_at": now, "updated_at": now, "is_seeded": True,
                }
                await db.subject_allocations.update_one(
                    {"programme_id": PROGRAMME_ID, "academic_year_id": batch["academic_year_id"],
                     "batch_id": batch["id"], "semester_id": semester_id,
                     "subject_id": subject_id(source["code"])},
                    {"$setOnInsert": row}, upsert=True)
        if config["electives"]:
            group = {
                "id": group_id(batch_code, semester_number), "name": "General electives",
                "programme_id": PROGRAMME_ID, "academic_year_id": batch["academic_year_id"],
                "batch_id": batch["id"], "semester_id": semester_id,
                "required_selections": 1, "status": "active",
                "created_at": now, "updated_at": now, "is_seeded": True,
            }
            await db.elective_groups.update_one(
                {"programme_id": PROGRAMME_ID, "academic_year_id": batch["academic_year_id"],
                 "batch_id": batch["id"], "semester_id": semester_id, "name": group["name"]},
                {"$setOnInsert": group}, upsert=True)


async def offering_context(admission_year, semester):
    programme = await db.programmes.find_one(
        {"code": AC.PROGRAMME["code"], "status": {"$ne": "archived"}}, {"_id": 0})
    if not programme:
        return None
    batch = await db.batches.find_one(
        {"programme_id": programme["id"], "code": admission_year,
         "status": {"$ne": "archived"}}, {"_id": 0})
    if not batch:
        return None
    term = await db.semesters.find_one(
        {"programme_id": programme["id"], "batch_id": batch["id"],
         "number": int(semester), "status": {"$ne": "archived"}}, {"_id": 0})
    if not term:
        return None
    return programme, batch, term


async def registration_subject_config(admission_year, semester, allow_fallback=True):
    """Return active Mongo allocations in the legacy-compatible response shape."""
    context = await offering_context(admission_year, semester)
    if context:
        programme, batch, term = context
        allocations = await db.subject_allocations.find({
            "programme_id": programme["id"], "batch_id": batch["id"],
            "semester_id": term["id"], "status": "active",
        }, {"_id": 0}).sort("created_at", 1).to_list(200)
        if allocations:
            subjects = {
                row["id"]: row async for row in db.subjects.find(
                    {"id": {"$in": [a["subject_id"] for a in allocations]},
                     "status": "active"}, {"_id": 0})
            }
            compulsory, electives = [], []
            for allocation in allocations:
                subject = subjects.get(allocation["subject_id"])
                if not subject:
                    continue
                snapshot = {
                    "code": subject["code"], "name": subject["name"],
                    "credits": allocation["credits"], "subject_id": subject["id"],
                    "allocation_id": allocation["id"],
                }
                (electives if allocation["classification"] == "elective" else compulsory).append(snapshot)
            groups = await db.elective_groups.find({
                "programme_id": programme["id"], "batch_id": batch["id"],
                "semester_id": term["id"], "status": "active",
            }, {"_id": 0}).to_list(50)
            required = sum(int(group.get("required_selections", 0)) for group in groups)
            return {
                "configured": bool(compulsory or electives), "compulsory": compulsory,
                "electives": electives, "required_elective_selections": required,
                "compulsory_credits": sum(row["credits"] for row in compulsory),
                "source": "managed",
            }
    if allow_fallback:
        legacy = AC.get_subject_config(admission_year, semester)
        if legacy:
            return {
                "configured": True, "compulsory": [dict(row) for row in legacy["compulsory"]],
                "electives": [dict(row) for row in legacy["electives"]],
                "required_elective_selections": 1 if legacy["electives"] else 0,
                "compulsory_credits": sum(row["credits"] for row in legacy["compulsory"]),
                "source": "legacy_fallback",
            }
    return {"configured": False, "compulsory": [], "electives": [],
            "required_elective_selections": 0,
            "message": "No active subject allocation exists for the selected admission year and semester."}


async def build_enrollment_snapshot(admission_year, semester, elective_code):
    config = await registration_subject_config(admission_year, semester)
    if not config["configured"]:
        return None, config.get("message")
    required = config["required_elective_selections"]
    # The public registration contract currently carries one elective code.
    if required > 1:
        return None, "This offering requires multiple elective selections and is not available through the current registration form."
    chosen = next((row for row in config["electives"] if row["code"] == elective_code), None)
    if required == 1 and not chosen:
        return None, "Please select a valid elective subject for this semester."
    enrolled = [dict(row, classification="compulsory") for row in config["compulsory"]]
    if chosen:
        enrolled.append(dict(chosen, elective=True, classification="elective"))
    snapshot = {
        "compulsory": config["compulsory"], "elective": chosen,
        "enrolled_subjects": enrolled, "subject_count": len(enrolled),
        "total_credits": sum(row["credits"] for row in enrolled),
        "required_elective_selections": required,
        "snapshot_at": now_iso(), "configuration_source": config.get("source"),
    }
    return snapshot, None


async def faculty_subject_options():
    rows = await db.subject_allocations.find(
        {"status": "active"}, {"_id": 0}).to_list(1000)
    subject_map = {
        row["id"]: row async for row in db.subjects.find(
            {"id": {"$in": [item["subject_id"] for item in rows]}, "status": "active"},
            {"_id": 0})
    }
    batches = {
        row["id"]: row async for row in db.batches.find(
            {"id": {"$in": [item["batch_id"] for item in rows]}}, {"_id": 0})
    }
    semesters = {
        row["id"]: row async for row in db.semesters.find(
            {"id": {"$in": [item["semester_id"] for item in rows]}}, {"_id": 0})
    }
    output = []
    for allocation in rows:
        subject, batch, term = (subject_map.get(allocation["subject_id"]),
                                batches.get(allocation["batch_id"]),
                                semesters.get(allocation["semester_id"]))
        if subject and batch and term:
            output.append({
                "code": subject["code"], "name": subject["name"],
                "credits": allocation["credits"], "admission_year": batch["code"],
                "batch": batch["code"], "semester": term["number"],
                "classification": allocation["classification"],
            })
    return output


async def subject_for_assignment(code, admission_year, semester):
    options = await faculty_subject_options()
    return next((row for row in options if row["code"] == code and
                 row["admission_year"] == admission_year and
                 int(row["semester"]) == int(semester)), None)


async def historical_enrollment_exists(allocation):
    subject = await db.subjects.find_one({"id": allocation["subject_id"]}, {"_id": 0})
    batch = await db.batches.find_one({"id": allocation["batch_id"]}, {"_id": 0})
    term = await db.semesters.find_one({"id": allocation["semester_id"]}, {"_id": 0})
    if not subject or not batch or not term:
        return False
    return await db.users.find_one({
        "role": "student", "academic.batch": batch["code"],
        "academic.semester": term["number"],
        "academic.enrollment.enrolled_subjects.code": subject["code"],
    }, {"_id": 1}) is not None


def clean(value):
    return re.sub(r"\s+", " ", str(value or "").strip())

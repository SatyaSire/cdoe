"""Mongo-backed academic structure access with legacy-safe defaults."""
from datetime import datetime, timezone

from db import db
import academic_data as AC

COLLECTIONS = ("programmes", "academic_years", "batches", "semesters")


def now_iso():
    return datetime.now(timezone.utc).isoformat()


async def seed_academic_structure():
    """Idempotently materialize legacy academic defaults without overwriting edits."""
    now = now_iso()
    for collection in COLLECTIONS:
        for source in AC.ACADEMIC_STRUCTURE_SEED[collection]:
            record = {**source, "created_at": now, "updated_at": now, "is_seeded": True}
            await db[collection].update_one(
                {"id": source["id"]}, {"$setOnInsert": record}, upsert=True)


async def registration_configuration():
    """Return active-compatible structures for registration and legacy clients."""
    programmes = await db.programmes.find(
        {"status": {"$ne": "archived"}}, {"_id": 0}).sort("name", 1).to_list(100)
    years = await db.academic_years.find(
        {"status": {"$ne": "archived"}}, {"_id": 0}).sort("start_date", 1).to_list(100)
    batches = await db.batches.find(
        {"status": {"$ne": "archived"}}, {"_id": 0}).sort("start_date", 1).to_list(100)
    semesters = await db.semesters.find(
        {"status": {"$ne": "archived"}}, {"_id": 0}).sort(
            [("batch_id", 1), ("number", 1)]).to_list(500)
    if not programmes:
        programmes = [{**AC.ACADEMIC_STRUCTURE_SEED["programmes"][0]}]
    if not years:
        years = [{**row} for row in AC.ACADEMIC_STRUCTURE_SEED["academic_years"]]
    if not batches:
        batches = [{**row} for row in AC.ACADEMIC_STRUCTURE_SEED["batches"]]
    if not semesters:
        semesters = [{**row} for row in AC.ACADEMIC_STRUCTURE_SEED["semesters"]]
    return {
        "programmes": programmes,
        "academic_years": years,
        "batch_records": batches,
        "semester_records": semesters,
        # Legacy response fields retained for existing registration clients.
        "programme": programmes[0],
        "admission_years": [row["name"] for row in years],
        "batches": [row["code"] for row in batches],
        "semesters": sorted({row["number"] for row in semesters}),
    }


async def validate_registration_structure(programme_code: str, admission_year: str,
                                          batch_code: str, semester: int):
    programme = await db.programmes.find_one(
        {"code": programme_code, "status": {"$ne": "archived"}}, {"_id": 0})
    if not programme:
        # Startup seeding can be unavailable during maintenance or isolated
        # migrations; retain the legacy structure as a safe read-only fallback.
        if (programme_code == AC.PROGRAMME["code"] and
                admission_year in AC.ADMISSION_YEARS and
                batch_code in AC.BATCHES and int(semester) in AC.SEMESTERS and
                batch_code == admission_year):
            return None
        return "Select a valid programme."
    year = await db.academic_years.find_one(
        {"name": admission_year, "programme_id": programme["id"],
         "status": {"$ne": "archived"}}, {"_id": 0})
    if not year:
        return "Select a valid admission year."
    batch = await db.batches.find_one(
        {"code": batch_code, "programme_id": programme["id"],
         "academic_year_id": year["id"], "status": {"$ne": "archived"}}, {"_id": 0})
    if not batch:
        return "Select a valid batch for the programme and admission year."
    sem = await db.semesters.find_one(
        {"number": int(semester), "programme_id": programme["id"],
         "batch_id": batch["id"], "status": {"$ne": "archived"}}, {"_id": 0})
    if not sem:
        return "Select a valid semester for the selected batch."
    return None

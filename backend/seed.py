"""Idempotent seeding of demo accounts. Runs only when DEMO_MODE is enabled."""
import os
import uuid
import logging
from datetime import datetime, timezone

from db import db
from auth_core import hash_password
from academic_data import DEMO_ACCOUNTS, DEMO_PASSWORD, build_enrollment

logger = logging.getLogger(__name__)


def demo_enabled() -> bool:
    return os.environ.get("DEMO_MODE", "false").lower() == "true"


async def seed_demo_accounts() -> None:
    if not demo_enabled():
        logger.info("DEMO_MODE off — skipping demo seed")
        return
    now = datetime.now(timezone.utc).isoformat()
    for acc in DEMO_ACCOUNTS:
        existing = await db.users.find_one({"email": acc["email"]})
        academic = None
        if acc.get("academic"):
            a = acc["academic"]
            enrollment, err = build_enrollment(a["admission_year"], a["semester"], a["elective_code"])
            academic = {
                "programme": "MSC-CS-MU-CDOE",
                "admission_year": a["admission_year"],
                "batch": a["batch"],
                "semester": a["semester"],
                "elective_code": a["elective_code"],
                "enrollment": enrollment,
            } if not err else None
        doc = {
            "email": acc["email"],
            "full_name": acc["full_name"],
            "role": acc["role"],
            "roles": acc.get("roles", [acc["role"]]),
            "status": acc.get("status", "approved"),
            "is_active": True,
            "is_demo": True,
            "role_id": acc["role_id"],
            "description": acc.get("description", ""),
            "password_hash": hash_password(DEMO_PASSWORD),
            "academic": academic,
            "faculty_profile": acc.get("faculty_profile"),
            "rep_profile": acc.get("rep_profile"),
            "country_code": "+91",
            "updated_at": now,
        }
        if existing:
            doc["id"] = existing["id"]
            doc["created_at"] = existing.get("created_at", now)
            doc["reference_number"] = existing.get("reference_number")
            await db.users.replace_one({"id": existing["id"]}, doc)
        else:
            doc["id"] = str(uuid.uuid4())
            doc["created_at"] = now
            doc["reference_number"] = _ref_for(acc["role_id"])
            await db.users.insert_one(doc)
    logger.info("Seeded %d demo accounts", len(DEMO_ACCOUNTS))


def _ref_for(role_id: str) -> str:
    import hashlib
    return "MU-CDOE-2026-" + str(int(hashlib.sha256(role_id.encode()).hexdigest(), 16) % 9000 + 1000)

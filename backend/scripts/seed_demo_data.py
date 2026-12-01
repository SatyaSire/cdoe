"""Explicitly seed the isolated local CDOE demonstration database."""
import asyncio
import os
import sys
from pathlib import Path

BACKEND_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND_ROOT))

from seeds.safety import require_local_environment


def safe_message(exc):
    message = str(exc)
    for name in (
        "MONGO_URL", "JWT_SECRET", "DEMO_SEED_SUPER_ADMIN_PASSWORD",
        "DEMO_SEED_STUDENT_1_PASSWORD", "DEMO_SEED_STUDENT_2_PASSWORD",
        "DEMO_SEED_STUDENT_3_PASSWORD", "DEMO_SEED_PENDING_STUDENT_PASSWORD",
        "DEMO_SEED_FACULTY_1_PASSWORD", "DEMO_SEED_FACULTY_2_PASSWORD",
    ):
        secret = os.environ.get(name)
        if secret:
            message = message.replace(secret, "[redacted]")
    return f"{type(exc).__name__}: {message or 'no further details'}"


def print_report(report):
    for item in report.items:
        print(
            f"{item['status'].upper():24} "
            f"{item['collection']}:{item['id']}"
        )
    for error in report.errors:
        print(f"FAIL {error['phase']}: {error['message']}")
    print(
        f"Seed summary: {len(report.items)} record actions, "
        f"{len(report.errors)} failures."
    )


async def main():
    client = None
    try:
        require_local_environment(require_opt_in=True)
        from db import client as mongo_client
        client = mongo_client
        from server import seed_academic_structure
        from subject_service import seed_subject_configuration
        from seeds.seed_service import seed_demo_dataset

        await seed_academic_structure()
        await seed_subject_configuration()
        report = await seed_demo_dataset()
        print_report(report)
        return 1 if report.failed else 0
    except Exception as exc:
        print(f"FAIL seed setup: {safe_message(exc)}", file=sys.stderr)
        return 1
    finally:
        if client is not None:
            client.close()


if __name__ == "__main__":
    raise SystemExit(asyncio.run(main()))

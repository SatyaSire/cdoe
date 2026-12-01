"""Read-only validation of the isolated local CDOE demonstration database."""
import asyncio
import os
import sys
from pathlib import Path

BACKEND_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND_ROOT))

from seeds.safety import require_local_environment


def safe_message(exc):
    message = str(exc)
    for name in ("MONGO_URL", "JWT_SECRET"):
        secret = os.environ.get(name)
        if secret:
            message = message.replace(secret, "[redacted]")
    return f"{type(exc).__name__}: {message or 'no further details'}"


async def main():
    client = None
    try:
        require_local_environment()
        from db import client as mongo_client
        from seeds.validation import validate_demo_dataset

        client = mongo_client
        report = await validate_demo_dataset()
        for check in report.checks:
            print(f"{check.status:7} {check.label}: {check.detail}")
        if report.unsupported:
            print("\nUnsupported workflows:")
            for limitation in report.unsupported:
                print(f"WARNING {limitation}")
        failures = sum(check.status == "FAIL" for check in report.checks)
        warnings = sum(check.status == "WARNING" for check in report.checks) + len(report.unsupported)
        print(
            f"\nValidation summary: {len(report.checks) - failures - warnings} PASS, "
            f"{warnings} WARNING, {failures} FAIL."
        )
        return 1 if report.failed else 0
    except Exception as exc:
        print(f"FAIL validation setup: {safe_message(exc)}", file=sys.stderr)
        return 1
    finally:
        if client is not None:
            client.close()


if __name__ == "__main__":
    raise SystemExit(asyncio.run(main()))

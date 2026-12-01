"""Fail-closed local database safety checks for demo tooling."""
import os
from pathlib import Path
from urllib.parse import urlsplit

from dotenv import load_dotenv

BACKEND_ROOT = Path(__file__).resolve().parents[1]
APPROVED_DATABASE = "cdoe_demo_local"
LOCAL_HOSTS = {"localhost", "127.0.0.1", "::1"}


def load_local_environment():
    load_dotenv(BACKEND_ROOT / ".env")


def environment_errors(require_opt_in=False):
    load_local_environment()
    errors = []
    if os.environ.get("APP_ENV", "").strip().lower() != "development":
        errors.append("APP_ENV must be explicitly set to development.")
    if require_opt_in and os.environ.get("ALLOW_DEMO_SEED", "").strip().lower() != "true":
        errors.append("ALLOW_DEMO_SEED=true is required to write demo data.")
    if os.environ.get("DB_NAME", "").strip() != APPROVED_DATABASE:
        errors.append(f"DB_NAME must be exactly {APPROVED_DATABASE}.")
    mongo_url = os.environ.get("MONGO_URL", "").strip()
    if not mongo_url:
        errors.append("MONGO_URL must be configured.")
    else:
        try:
            parsed = urlsplit(mongo_url)
            if parsed.scheme not in {"mongodb", "mongodb+srv"}:
                errors.append("MONGO_URL must use the MongoDB URI scheme.")
            if parsed.hostname not in LOCAL_HOSTS or parsed.scheme == "mongodb+srv":
                errors.append("MONGO_URL must point to a local MongoDB host.")
        except ValueError:
            errors.append("MONGO_URL is malformed.")
    return errors


def require_local_environment(require_opt_in=False):
    errors = environment_errors(require_opt_in=require_opt_in)
    if errors:
        raise RuntimeError("Unsafe demo database environment: " + " ".join(errors))

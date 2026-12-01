"""Demo-mode login flag and deprecated, non-mutating legacy seed entry point."""
import os
import logging

logger = logging.getLogger(__name__)


def demo_enabled() -> bool:
    return os.environ.get("DEMO_MODE", "false").lower() == "true"


async def seed_demo_accounts() -> None:
    logger.warning(
        "Legacy automatic demo-account seeding is disabled. "
        "Use backend/scripts/seed_demo_data.py with its local-only safety guards."
    )

"""
Single source of truth for DEMO_MODE safety guards.

When DEMO_MODE=true:
- Backend MUST be connected to `nielit_smart_centre_demo` (refuses to start otherwise).
- MQTT subscriber is explicitly blocked in code (even if broker credentials exist in .env).
- Outbound email is explicitly blocked in code (even if SMTP credentials exist in .env).
"""

import os
from sqlalchemy import text

DEMO_DB_NAME = "nielit_smart_centre_demo"


def is_demo_mode() -> bool:
    return (os.getenv("DEMO_MODE") or "").strip().lower() in {"1", "true", "yes", "on"}


def assert_demo_database_matches(engine_or_session) -> None:
    """
    Raise RuntimeError immediately if DEMO_MODE=true and connected database is
    not literally `nielit_smart_centre_demo`.
    """
    if not is_demo_mode():
        return
    if hasattr(engine_or_session, "connect"):
        with engine_or_session.connect() as conn:
            current_db = conn.execute(text("SELECT current_database()")).scalar()
    else:
        current_db = engine_or_session.execute(text("SELECT current_database()")).scalar()
    if current_db != DEMO_DB_NAME:
        raise RuntimeError(
            f"ABORT: DEMO_MODE=true requires database '{DEMO_DB_NAME}', "
            f"but connected to '{current_db}'. Refusing to start."
        )

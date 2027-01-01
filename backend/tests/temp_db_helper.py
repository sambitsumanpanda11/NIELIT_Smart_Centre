"""
Shared temporary PostgreSQL database helper for isolated in-process backend tests.

Guarantees:
- Creates a brand-new temporary DB whose name differs from the live DB (aborts if equal).
- Builds schema strictly via `alembic upgrade head`.
- Sets DATABASE_URL to the temp DB and clears all SMTP/email env vars before app import.
- Verifies SELECT current_database() != live DB name.
- Always drops the temporary DB on exit, even when a test raises an exception.
"""

import contextlib
import os
import subprocess
from pathlib import Path

from dotenv import load_dotenv
from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url

BACKEND_DIR = Path(__file__).resolve().parent.parent
ENV_FILE = BACKEND_DIR / ".env"

SMTP_ENV_KEYS = (
    "SMTP_HOST",
    "SMTP_USER",
    "SMTP_USERNAME",
    "SMTP_PASSWORD",
    "SMTP_FROM",
    "SMTP_FROM_EMAIL",
    "EMAIL_HOST",
    "MAIL_SERVER",
    "SENDGRID_API_KEY",
)


def abort_if_live_db(db_session_or_engine) -> str:
    """
    Safety guard for any DB-writing test:
    aborts immediately if the connected PostgreSQL database matches the live DB
    configured in backend/.env.
    """
    env_vals = {}
    if ENV_FILE.exists():
        from dotenv import dotenv_values
        env_vals = dotenv_values(ENV_FILE)
    live_url = env_vals.get("DATABASE_URL") or os.environ.get("DATABASE_URL")
    if not live_url:
        raise RuntimeError("ABORT: Cannot verify target DB — DATABASE_URL missing.")
    live_db_name = make_url(live_url).database
    current_db = db_session_or_engine.execute(text("SELECT current_database()")).scalar()
    if not current_db or current_db == live_db_name:
        raise RuntimeError(
            f"ABORT: Refusing to run DB-writing test against live database '{live_db_name}' "
            f"(connected to '{current_db}')."
        )
    return current_db


@contextlib.contextmanager
def isolated_temp_db(temp_db_name: str, seed_sql: Path | None = None):
    if ENV_FILE.exists():
        load_dotenv(ENV_FILE)
    raw_url = os.environ.get("DATABASE_URL")
    if not raw_url:
        raise RuntimeError("DATABASE_URL is not configured.")

    parsed = make_url(raw_url)
    live_db_name = parsed.database
    if not temp_db_name or temp_db_name == live_db_name:
        raise RuntimeError(f"ABORT: Refusing to use live database '{live_db_name}' as temp DB.")
    if not temp_db_name.endswith("_test"):
        raise RuntimeError(f"ABORT: Temp DB name '{temp_db_name}' must end with '_test'.")

    admin_url = parsed.set(database="postgres").render_as_string(hide_password=False)
    temp_url = parsed.set(database=temp_db_name).render_as_string(hide_password=False)

    # Clear real email / OTP credentials before importing any app module
    for key in SMTP_ENV_KEYS:
        os.environ[key] = ""

    admin_eng = create_engine(admin_url, isolation_level="AUTOCOMMIT")
    try:
        with admin_eng.connect() as conn:
            conn.execute(
                text(
                    "SELECT pg_terminate_backend(pid) FROM pg_stat_activity "
                    "WHERE datname = :db AND pid <> pg_backend_pid()"
                ),
                {"db": temp_db_name},
            )
            conn.execute(text(f'DROP DATABASE IF EXISTS "{temp_db_name}"'))
            conn.execute(text(f'CREATE DATABASE "{temp_db_name}"'))

        os.environ["DATABASE_URL"] = temp_url

        if seed_sql is not None:
            import shutil
            psql = shutil.which("psql")
            if not psql:
                for base in (Path(r"C:\Program Files\PostgreSQL"), Path(r"C:\Program Files (x86)\PostgreSQL")):
                    if base.exists():
                        matches = sorted(base.glob("*/bin/psql.exe"), reverse=True)
                        if matches:
                            psql = str(matches[0])
                            break
            pg_env = os.environ.copy()
            if parsed.password:
                pg_env["PGPASSWORD"] = parsed.password
            res = subprocess.run(
                [
                    psql,
                    "-h", parsed.host or "127.0.0.1",
                    "-p", str(parsed.port or 5432),
                    "-U", parsed.username or "postgres",
                    "-d", temp_db_name,
                    "-v", "ON_ERROR_STOP=1",
                    "-q",
                    "-f", str(seed_sql),
                ],
                env=pg_env,
                capture_output=True,
                text=True,
            )
            if res.returncode != 0:
                raise RuntimeError(f"Failed restoring seed backup:\n{res.stderr}")

        # Build / upgrade schema strictly via Alembic migrations
        alembic_exe = str(BACKEND_DIR / "venv" / "Scripts" / "alembic.exe")
        alembic_env = os.environ.copy()
        alembic_env["DATABASE_URL"] = temp_url
        mig = subprocess.run(
            [alembic_exe, "upgrade", "head"],
            cwd=str(BACKEND_DIR),
            env=alembic_env,
            capture_output=True,
            text=True,
        )
        if mig.returncode != 0:
            raise RuntimeError(f"alembic upgrade head failed:\n{mig.stderr}\n{mig.stdout}")

        # Double-check connected database is NOT the live database
        verify_eng = create_engine(temp_url)
        try:
            with verify_eng.connect() as conn:
                current_db = conn.execute(text("SELECT current_database()")).scalar()
                if current_db == live_db_name or current_db != temp_db_name:
                    raise RuntimeError(f"ABORT: Connected to unexpected DB '{current_db}' (live='{live_db_name}').")
        finally:
            verify_eng.dispose()

        yield temp_url
    finally:
        with admin_eng.connect() as conn:
            conn.execute(
                text(
                    "SELECT pg_terminate_backend(pid) FROM pg_stat_activity "
                    "WHERE datname = :db AND pid <> pg_backend_pid()"
                ),
                {"db": temp_db_name},
            )
            conn.execute(text(f'DROP DATABASE IF EXISTS "{temp_db_name}"'))
        admin_eng.dispose()

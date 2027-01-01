
import os
from pathlib import Path
from dotenv import load_dotenv

# Always load .env from the backend root directory
ENV_FILE = Path(__file__).resolve().parents[2] / ".env"
load_dotenv(dotenv_path=ENV_FILE, override=False)

# Gmail SMTP settings
SMTP_HOST = os.getenv("SMTP_HOST", "smtp.gmail.com")
SMTP_PORT = int(os.getenv("SMTP_PORT", "587"))

# Support both old and new variable names
SMTP_USERNAME = (
    os.getenv("SMTP_USERNAME") or os.getenv("SMTP_USER") or ""
).strip()

SMTP_PASSWORD = os.getenv("SMTP_PASSWORD", "").strip()

SMTP_FROM_EMAIL = (
    os.getenv("SMTP_FROM_EMAIL") or os.getenv("SMTP_FROM") or SMTP_USERNAME
).strip()

# MSG91 settings
MSG91_AUTH_KEY = os.getenv("MSG91_AUTH_KEY", "").strip()
MSG91_TEMPLATE_ID = os.getenv("MSG91_TEMPLATE_ID", "").strip()
MSG91_SENDER_ID = os.getenv("MSG91_SENDER_ID", "").strip()


def get_email_configuration_status():
    from app.core.demo_mode import is_demo_mode

    if is_demo_mode():
        return {
            "configured": False,
            "missing": ["DEMO_MODE_DISABLED"],
        }

    required = {
        "SMTP_USERNAME": SMTP_USERNAME,
        "SMTP_PASSWORD": SMTP_PASSWORD,
        "SMTP_FROM_EMAIL": SMTP_FROM_EMAIL,
    }

    return {
        "configured": all(required.values()),
        "missing": [
            key for key, value in required.items() if not value
        ],
    }


def get_sms_configuration_status():
    required = {
        "MSG91_AUTH_KEY": MSG91_AUTH_KEY,
        "MSG91_TEMPLATE_ID": MSG91_TEMPLATE_ID,
    }

    return {
        "configured": all(required.values()),
        "missing": [
            key for key, value in required.items() if not value
        ],
    }

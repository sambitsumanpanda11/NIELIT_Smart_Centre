
import os
import secrets
from pathlib import Path

from dotenv import load_dotenv

env_path = Path(__file__).resolve().parent.parent.parent / ".env"
if env_path.exists():
    load_dotenv(dotenv_path=env_path)

load_dotenv()


class Settings:
    # Application environment
    ENVIRONMENT: str = os.getenv("ENVIRONMENT", "development").strip().lower()

    # Database
    DATABASE_URL: str = os.getenv("DATABASE_URL", "").strip()

    # JWT configuration
    JWT_SECRET_KEY: str = os.getenv("JWT_SECRET_KEY", "").strip()
    JWT_ALGORITHM: str = os.getenv("JWT_ALGORITHM", "HS256").strip().upper()

    ACCESS_TOKEN_EXPIRE_MINUTES: int = int(
        os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "30")
    )
    REFRESH_TOKEN_EXPIRE_DAYS: int = int(
        os.getenv("REFRESH_TOKEN_EXPIRE_DAYS", "1")
    )
    REMEMBER_ME_EXPIRE_DAYS: int = int(
        os.getenv("REMEMBER_ME_EXPIRE_DAYS", "30")
    )

    # Frontend and cookie configuration
    FRONTEND_URL: str = os.getenv(
        "FRONTEND_URL",
        "http://localhost:5173"
    ).rstrip("/")

    COOKIE_SECURE: bool = (
        os.getenv("COOKIE_SECURE", "false").lower() == "true"
    )
    COOKIE_SAMESITE: str = os.getenv("COOKIE_SAMESITE", "lax").lower()
    REFRESH_COOKIE_NAME: str = "nielit_refresh_token"

    # Email OTP
    EMAIL_OTP_SECRET_KEY: str = os.getenv(
        "EMAIL_OTP_SECRET_KEY", ""
    ).strip()

    # Personal information encryption
    PII_ENCRYPTION_KEY: str = os.getenv(
        "PII_ENCRYPTION_KEY", ""
    ).strip()
    PII_LOOKUP_SECRET_KEY: str = os.getenv(
        "PII_LOOKUP_SECRET_KEY", ""
    ).strip()

    # RabbitMQ MQTT configuration
    MQTT_BROKER: str = os.getenv(
        "MQTT_BROKER", "127.0.0.1"
    ).strip()

    MQTT_PORT: int = int(
        os.getenv("MQTT_PORT", "1883")
    )

    MQTT_USERNAME: str = os.getenv(
        "MQTT_USERNAME", ""
    ).strip()

    MQTT_PASSWORD: str = os.getenv(
        "MQTT_PASSWORD", ""
    ).strip()

    MQTT_ATTENDANCE_TOPIC: str = os.getenv(
        "MQTT_ATTENDANCE_TOPIC",
        "nielit/smartcentre/attendance"
    ).strip()

    # Rate limiting and account lockout
    LOGIN_RATE_LIMIT_MAX_ATTEMPTS: int = int(
        os.getenv("LOGIN_RATE_LIMIT_MAX_ATTEMPTS", "10")
    )
    LOGIN_RATE_LIMIT_WINDOW_SECONDS: int = int(
        os.getenv("LOGIN_RATE_LIMIT_WINDOW_SECONDS", "300")
    )
    ACCOUNT_LOCKOUT_THRESHOLD: int = int(
        os.getenv("ACCOUNT_LOCKOUT_THRESHOLD", "5")
    )
    ACCOUNT_LOCKOUT_MINUTES: int = int(
        os.getenv("ACCOUNT_LOCKOUT_MINUTES", "15")
    )

    # SMTP
    SMTP_HOST: str = os.getenv("SMTP_HOST", "").strip()
    SMTP_PORT: int = int(os.getenv("SMTP_PORT", "587") or "587")
    SMTP_USER: str = os.getenv("SMTP_USER", "").strip()
    SMTP_PASSWORD: str = os.getenv("SMTP_PASSWORD", "").strip()
    SMTP_FROM: str = os.getenv("SMTP_FROM", "").strip()
    SMTP_USE_TLS: bool = (
        os.getenv("SMTP_USE_TLS", "true").lower() == "true"
    )

    @property
    def smtp_configured(self) -> bool:
        return bool(self.SMTP_HOST and (self.SMTP_FROM or self.SMTP_USER))

    def validate_security_settings(self) -> None:
        if self.ENVIRONMENT not in {"development", "testing", "production"}:
            raise RuntimeError(
                "ENVIRONMENT must be development, testing, or production."
            )

        if self.JWT_ALGORITHM != "HS256":
            raise RuntimeError(
                "Only HS256 is currently supported by this application."
            )

        if self.ENVIRONMENT == "production":
            if len(self.JWT_SECRET_KEY.encode("utf-8")) < 32:
                raise RuntimeError(
                    "Production requires a JWT_SECRET_KEY of at least 32 bytes."
                )

            if not self.COOKIE_SECURE:
                raise RuntimeError(
                    "COOKIE_SECURE must be true in production."
                )

            if self.COOKIE_SAMESITE not in {"lax", "strict", "none"}:
                raise RuntimeError(
                    "Invalid COOKIE_SAMESITE configuration."
                )

            if self.COOKIE_SAMESITE == "none" and not self.COOKIE_SECURE:
                raise RuntimeError(
                    "SameSite=None requires secure cookies."
                )


settings = Settings()
settings.validate_security_settings()

# Development only: preserve a working local application when no
# JWT secret is configured. Production never uses a generated fallback.
if not settings.JWT_SECRET_KEY:
    if settings.ENVIRONMENT == "production":
        raise RuntimeError("Production JWT_SECRET_KEY is required.")
    settings.JWT_SECRET_KEY = secrets.token_hex(32)

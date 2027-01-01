import hashlib
import secrets
import time
import hmac
from collections import defaultdict, deque
from datetime import datetime, timedelta, timezone
from threading import Lock
from typing import Any, Deque, Dict, Optional

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError

from app.core.config import settings

password_hasher = PasswordHasher(
    time_cost=3,
    memory_cost=65536,
    parallelism=4,
    hash_len=32,
    salt_len=16,
)


def hash_password(plain_password: str) -> str:
    return password_hasher.hash(plain_password)


def verify_password(plain_password: str, password_hash: str) -> bool:
    if not plain_password or not password_hash:
        return False
    try:
        return password_hasher.verify(password_hash, plain_password)
    except (VerifyMismatchError, VerificationError, InvalidHashError):
        return False


def needs_password_rehash(password_hash: str) -> bool:
    try:
        return password_hasher.check_needs_rehash(password_hash)
    except Exception:
        return False


def hash_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def generate_secure_token(nbytes: int = 32) -> str:
    return secrets.token_urlsafe(nbytes)

def generate_email_otp() -> str:
    return f"{secrets.randbelow(900000) + 100000:06d}"


def _hash_scoped_otp(scope: str, subject: str, otp: str) -> str:
    secret = settings.EMAIL_OTP_SECRET_KEY

    if len(secret) < 64:
        raise RuntimeError("EMAIL_OTP_SECRET_KEY is missing or invalid.")

    if not otp.isdigit() or len(otp) != 6:
        raise ValueError("OTP must contain exactly six digits.")

    message = f"{scope}:v1:{subject}:{otp}".encode("utf-8")

    return hmac.new(
        secret.encode("utf-8"),
        message,
        hashlib.sha256,
    ).hexdigest()


def _verify_scoped_otp(scope: str, subject: str, otp: str, stored_hash: str) -> bool:
    if not stored_hash:
        return False

    try:
        calculated_hash = _hash_scoped_otp(scope, subject, otp)
    except (ValueError, RuntimeError):
        return False

    return hmac.compare_digest(calculated_hash, stored_hash)


def hash_email_otp(user_id: int, otp: str) -> str:
    return _hash_scoped_otp("email-otp", str(user_id), otp)


def verify_email_otp(user_id: int, otp: str, stored_hash: str) -> bool:
    return _verify_scoped_otp("email-otp", str(user_id), otp, stored_hash)


def hash_registration_email_otp(email_hash: str, otp: str) -> str:
    return _hash_scoped_otp("reg-email-otp", email_hash, otp)


def verify_registration_email_otp(email_hash: str, otp: str, stored_hash: str) -> bool:
    return _verify_scoped_otp("reg-email-otp", email_hash, otp, stored_hash)

def create_access_token(
    subject: str,
    role: str,
    username: str,
    session_jti: Optional[str] = None,
    expires_delta: Optional[timedelta] = None,
) -> str:
    now = datetime.now(timezone.utc)
    expire = now + (expires_delta or timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES))
    payload: Dict[str, Any] = {
        "sub": str(subject),
        "role": role,
        "username": username,
        "type": "access",
        "iat": int(now.timestamp()),
        "exp": int(expire.timestamp()),
        "jti": session_jti or secrets.token_hex(16),
    }
    return jwt.encode(payload, settings.JWT_SECRET_KEY, algorithm=settings.JWT_ALGORITHM)


def decode_access_token(token: str) -> Dict[str, Any]:
    return jwt.decode(
        token,
        settings.JWT_SECRET_KEY,
        algorithms=[settings.JWT_ALGORITHM],
        options={"require": ["sub", "exp", "type"]},
    )


class SlidingWindowRateLimiter:
    """Thread-safe in-memory sliding-window rate limiter for auth endpoints."""

    def __init__(self) -> None:
        self._hits: Dict[str, Deque[float]] = defaultdict(deque)
        self._lock = Lock()

    def is_allowed(self, key: str, max_attempts: int, window_seconds: int) -> tuple[bool, int]:
        now = time.monotonic()
        cutoff = now - window_seconds
        with self._lock:
            bucket = self._hits[key]
            while bucket and bucket[0] <= cutoff:
                bucket.popleft()
            if len(bucket) >= max_attempts:
                retry_after = max(1, int(window_seconds - (now - bucket[0])))
                return False, retry_after
            bucket.append(now)
            return True, 0

    def reset(self, key: str) -> None:
        with self._lock:
            self._hits.pop(key, None)


auth_rate_limiter = SlidingWindowRateLimiter()

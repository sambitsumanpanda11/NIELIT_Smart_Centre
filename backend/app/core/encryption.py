
import base64
import hashlib
import hmac
import os

from cryptography.hazmat.primitives.ciphers.aead import AESGCM

from app.core.config import settings


ENCRYPTED_PREFIX = "enc:v1:"
NONCE_LENGTH = 12


def _get_encryption_key() -> bytes:
    try:
        key = base64.urlsafe_b64decode(settings.PII_ENCRYPTION_KEY)
    except Exception as exc:
        raise RuntimeError("Invalid PII encryption key configuration.") from exc

    if len(key) != 32:
        raise RuntimeError("PII encryption key must be exactly 32 bytes.")

    return key


def _get_lookup_key() -> bytes:
    try:
        key = bytes.fromhex(settings.PII_LOOKUP_SECRET_KEY)
    except ValueError as exc:
        raise RuntimeError("Invalid PII lookup key configuration.") from exc

    if len(key) < 32:
        raise RuntimeError("PII lookup key must contain at least 32 bytes.")

    return key


def is_encrypted(value: str | None) -> bool:
    return isinstance(value, str) and value.startswith(ENCRYPTED_PREFIX)


def encrypt_pii(value: str | None) -> str | None:
    if value is None or value == "":
        return value

    if is_encrypted(value):
        raise ValueError("Value is already encrypted.")

    key = _get_encryption_key()
    nonce = os.urandom(NONCE_LENGTH)

    ciphertext = AESGCM(key).encrypt(
        nonce,
        value.encode("utf-8"),
        None,
    )

    encrypted_data = base64.urlsafe_b64encode(
        nonce + ciphertext
    ).decode("ascii")

    return ENCRYPTED_PREFIX + encrypted_data


def decrypt_pii(value: str | None) -> str | None:
    if value is None or value == "":
        return value

    if not is_encrypted(value):
        raise ValueError("Value is not in the supported encrypted format.")

    key = _get_encryption_key()

    try:
        encrypted_data = base64.urlsafe_b64decode(
            value[len(ENCRYPTED_PREFIX):]
        )

        if len(encrypted_data) <= NONCE_LENGTH:
            raise ValueError("Invalid encrypted data.")

        nonce = encrypted_data[:NONCE_LENGTH]
        ciphertext = encrypted_data[NONCE_LENGTH:]

        plaintext = AESGCM(key).decrypt(
            nonce,
            ciphertext,
            None,
        )

        return plaintext.decode("utf-8")

    except Exception as exc:
        raise ValueError(
            "Unable to decrypt personal information. Check the encryption key and data."
        ) from exc


def normalize_email(email: str) -> str:
    return email.strip().casefold()


def email_lookup_hash(email: str) -> str:
    normalized_email = normalize_email(email)

    return hmac.new(
        _get_lookup_key(),
        normalized_email.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()

from datetime import date

from sqlalchemy.types import TypeDecorator, Text

from app.core.encryption import (
    encrypt_pii,
    decrypt_pii,
    is_encrypted,
)


class EncryptedText(TypeDecorator):
    """
    Stores encrypted text in the database and returns plaintext
    to Python application code.

    Legacy plaintext values remain readable during migration.
    """

    impl = Text
    cache_ok = True

    def process_bind_param(self, value, dialect):
        if value is None or value == "":
            return value

        if is_encrypted(value):
            raise ValueError(
                "EncryptedText received an already encrypted value."
            )

        return encrypt_pii(str(value))

    def process_result_value(self, value, dialect):
        if value is None or value == "":
            return value

        if is_encrypted(value):
            return decrypt_pii(value)

        # Temporary backward compatibility for existing plaintext rows.
        return value


class EncryptedDate(TypeDecorator):
    """
    Stores Python date values as encrypted ISO date strings.
    """

    impl = Text
    cache_ok = True

    def process_bind_param(self, value, dialect):
        if value is None:
            return None

        if isinstance(value, date):
            value = value.isoformat()

        if not isinstance(value, str):
            raise TypeError("EncryptedDate expects a date or ISO date string.")

        if is_encrypted(value):
            raise ValueError(
                "EncryptedDate received an already encrypted value."
            )

        return encrypt_pii(value)

    def process_result_value(self, value, dialect):
        if value is None or value == "":
            return None

        if is_encrypted(value):
            value = decrypt_pii(value)

        if isinstance(value, date):
            return value

        return date.fromisoformat(value)

import smtplib
import logging

from email.message import EmailMessage

from app.services.notification_config import (
    SMTP_HOST,
    SMTP_PORT,
    SMTP_USERNAME,
    SMTP_PASSWORD,
    SMTP_FROM_EMAIL,
)

logger = logging.getLogger(__name__)


def send_email(to_email: str, subject: str, body: str) -> bool:
    """
    Send a plain-text email using Gmail SMTP.
    Explicitly disabled in DEMO_MODE regardless of .env credentials.
    """
    from app.core.demo_mode import is_demo_mode

    if is_demo_mode():
        logger.warning("Email sending blocked in DEMO_MODE (to=%s, subject=%s).", to_email, subject)
        raise ValueError("Outbound email is disabled in DEMO_MODE.")

    if not all([
        SMTP_USERNAME,
        SMTP_PASSWORD,
        SMTP_FROM_EMAIL
    ]):
        raise ValueError("Gmail SMTP configuration is incomplete.")

    message = EmailMessage()
    message["Subject"] = subject
    message["From"] = SMTP_FROM_EMAIL
    message["To"] = to_email
    message.set_content(body)

    try:
        with smtplib.SMTP(SMTP_HOST, SMTP_PORT, timeout=20) as server:
            server.ehlo()
            server.starttls()
            server.ehlo()

            server.login(SMTP_USERNAME, SMTP_PASSWORD)
            server.send_message(message)

        logger.info("Email sent successfully to %s", to_email)
        return True

    except (smtplib.SMTPException, OSError):
        logger.exception("Email delivery failed")
        raise

def send_transactional_email(
    to_email: str,
    subject: str,
    body: str,
) -> tuple[bool, str]:
    """
    Compatibility wrapper for existing authentication and user workflows.
    Returns (success, message).
    """
    from app.core.demo_mode import is_demo_mode

    if is_demo_mode():
        logger.warning("Transactional email blocked in DEMO_MODE (to=%s, subject=%s).", to_email, subject)
        return False, "Outbound email is disabled in DEMO_MODE."
    try:
        send_email(to_email, subject, body)
        return True, "Email sent successfully."

    except (smtplib.SMTPException, OSError, ValueError):
        logger.exception("Transactional email failed for %s", to_email)
        return False, "Unable to send email. Please try again later."
from app.services.email_service import send_email

# Send a test email to your own Gmail account
recipient = "sambitsumanpanda@gmail.com"

try:
    result = send_email(
        to_email=recipient,
        subject="NIELIT Smart Centre - SMTP Test",
        body="""
Hello,

This is a test email from the NIELIT Smart Centre application.

Gmail SMTP integration is working successfully.

Regards,
NIELIT Smart Centre System
"""
    )

    if result:
        print("SUCCESS: Test email sent successfully.")

except Exception as error:
    print("FAILED: Email delivery unsuccessful.")
    print("Error type:", type(error).__name__)
    print("Error:", str(error))


import hmac
from datetime import datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy.orm import Session

from app.models.database_models import (
    AdminAuditLog,
    AuthToken,
    EmailOTP,
    RegistrationEmailOTP,
    User,
    UserSession,
)
from app.core.encryption import email_lookup_hash
from app.core.config import settings
from app.core.deps import get_current_user
from app.core.security import (
    auth_rate_limiter,
    create_access_token,
    generate_secure_token,
    generate_email_otp,
    hash_email_otp,
    hash_registration_email_otp,
    verify_email_otp,
    verify_registration_email_otp,
    hash_password,
    hash_token,
    needs_password_rehash,
    verify_password,
)
from app.database import get_db
from app.schemas.auth_schema import (
    ForgotPasswordRequest,
    LoginRequest,
    PreRegisterSendOTPRequest,
    RegisterRequest,
    RegisterResponse,
    ResendVerificationRequest,
    ResendEmailOTPRequest,
    ResetPasswordRequest,
    TokenResponse,
    UserProfileResponse,
    VerifyEmailRequest,
    VerifyEmailOTPRequest,
)
from app.services.email_service import send_transactional_email


router = APIRouter(
    prefix="/auth",
    tags=["Authentication & Security"],
)


# Pre-computed dummy Argon2id hash for constant-time rejection
# when a user does not exist.
_DUMMY_HASH = hash_password("DummyTimingProtection#2026")

def _get_user_by_email(db: Session, email: str):
    lookup_hash = email_lookup_hash(email)

    return (
        db.query(User)
        .filter(User.email_lookup_hash == lookup_hash)
        .first()
    )


def _get_client_ip(request: Request) -> str:
    return request.client.host if request.client else "unknown"


def _set_refresh_cookie(
    response: Response,
    raw_refresh_token: str,
    remember_me: bool,
) -> None:
    max_age = (
        settings.REMEMBER_ME_EXPIRE_DAYS * 86400
        if remember_me
        else None
    )

    response.set_cookie(
        key=settings.REFRESH_COOKIE_NAME,
        value=raw_refresh_token,
        httponly=True,
        secure=settings.COOKIE_SECURE,
        samesite=settings.COOKIE_SAMESITE,
        path="/auth",
        max_age=max_age,
    )


def _clear_refresh_cookie(response: Response) -> None:
    response.delete_cookie(
        key=settings.REFRESH_COOKIE_NAME,
        path="/auth",
        httponly=True,
        secure=settings.COOKIE_SECURE,
        samesite=settings.COOKIE_SAMESITE,
    )


# ============================================================
# AUTH CONFIGURATION
# ============================================================

@router.get("/config-status")
def get_auth_config_status():
    return {
        "email_service_configured": settings.smtp_configured,
    }


# ============================================================
# PRE-REGISTRATION EMAIL OTP (SEND & VERIFY BEFORE SUBMIT)
# ============================================================

@router.post("/register/send-otp")
def send_pre_registration_otp(
    payload: PreRegisterSendOTPRequest,
    request: Request,
    db: Session = Depends(get_db),
):
    client_ip = _get_client_ip(request)
    allowed, retry_after = auth_rate_limiter.is_allowed(
        f"reg_pre_otp_send:{client_ip}",
        5,
        300,
    )
    if not allowed:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Too many OTP requests. Try again in {retry_after} seconds.",
            headers={"Retry-After": str(retry_after)},
        )

    if _get_user_by_email(db, payload.email):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email address already exists.",
        )

    if payload.username:
        existing_username = (
            db.query(User)
            .filter(User.username.ilike(payload.username))
            .first()
        )
        if existing_username:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="This username is already taken. Please choose another.",
            )

    if not settings.smtp_configured:
        return {
            "sent": False,
            "otp_required": False,
            "message": "Email OTP service is not configured on this server. Submitting directly.",
        }

    now = datetime.utcnow()
    email_hash = email_lookup_hash(payload.email)

    otp_record = (
        db.query(RegistrationEmailOTP)
        .filter(RegistrationEmailOTP.email_lookup_hash == email_hash)
        .with_for_update()
        .first()
    )

    if otp_record and otp_record.last_sent_at and otp_record.used_at is None:
        cooldown_end = otp_record.last_sent_at + timedelta(seconds=60)
        if now < cooldown_end:
            retry_secs = max(1, int((cooldown_end - now).total_seconds()))
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=f"Please wait {retry_secs} seconds before requesting another OTP.",
                headers={"Retry-After": str(retry_secs)},
            )

    otp = generate_email_otp()
    otp_hash_val = hash_registration_email_otp(email_hash, otp)

    if otp_record:
        otp_record.otp_hash = otp_hash_val
        otp_record.verification_token_hash = None
        otp_record.attempts = 0
        otp_record.expires_at = now + timedelta(minutes=5)
        otp_record.last_sent_at = now
        otp_record.verified_at = None
        otp_record.used_at = None
    else:
        otp_record = RegistrationEmailOTP(
            email_lookup_hash=email_hash,
            otp_hash=otp_hash_val,
            attempts=0,
            expires_at=now + timedelta(minutes=5),
            last_sent_at=now,
        )
        db.add(otp_record)

    db.commit()

    applicant_name = payload.full_name or "Applicant"
    sent, mail_msg = send_transactional_email(
        payload.email,
        "NIELIT Smart Centre — Registration Email Verification OTP",
        (
            f"Hello {applicant_name},\n\n"
            "Please verify your email address before submitting your NIELIT Smart Centre registration.\n\n"
            f"Your 6-digit verification OTP is: {otp}\n\n"
            "This code expires in 5 minutes (maximum 5 attempts).\n\n"
            "NIELIT Bhubaneswar Smart Centre"
        ),
    )

    if not sent:
        otp_record.used_at = datetime.utcnow()
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Unable to deliver verification OTP: {mail_msg}",
        )

    return {
        "sent": True,
        "otp_required": True,
        "expires_in_seconds": 300,
        "message": f"Verification OTP sent to {payload.email}. Enter it below to complete registration.",
    }


@router.post("/register/verify-otp")
def verify_pre_registration_otp(
    payload: VerifyEmailOTPRequest,
    request: Request,
    db: Session = Depends(get_db),
):
    client_ip = _get_client_ip(request)
    allowed, retry_after = auth_rate_limiter.is_allowed(
        f"reg_pre_otp_verify:{client_ip}",
        10,
        300,
    )
    if not allowed:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Too many verification attempts. Try again in {retry_after} seconds.",
            headers={"Retry-After": str(retry_after)},
        )

    now = datetime.utcnow()
    email_hash = email_lookup_hash(payload.email)
    otp_record = (
        db.query(RegistrationEmailOTP)
        .filter(RegistrationEmailOTP.email_lookup_hash == email_hash)
        .with_for_update()
        .first()
    )

    if (
        not otp_record
        or otp_record.used_at is not None
        or otp_record.verified_at is not None
        or otp_record.expires_at <= now
        or otp_record.attempts >= 5
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or expired verification code.",
        )

    if not verify_registration_email_otp(email_hash, payload.otp, otp_record.otp_hash):
        otp_record.attempts += 1
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or expired verification code.",
        )

    verification_token = generate_secure_token(32)
    otp_record.verification_token_hash = hash_token(verification_token)
    otp_record.verified_at = now
    otp_record.expires_at = now + timedelta(minutes=15)
    db.commit()

    auth_rate_limiter.reset(f"reg_pre_otp_verify:{client_ip}")

    return {
        "verified": True,
        "verification_token": verification_token,
        "message": "Email verified successfully. Submitting registration request...",
    }


# ============================================================
# USER REGISTRATION WITH EMAIL OTP
# ============================================================

@router.post(
    "/register",
    response_model=RegisterResponse,
    status_code=status.HTTP_201_CREATED,
)
def register_user(
    payload: RegisterRequest,
    request: Request,
    db: Session = Depends(get_db),
):
    client_ip = _get_client_ip(request)

    allowed, retry_after = auth_rate_limiter.is_allowed(
        f"register:ip:{client_ip}",
        8,
        300,
    )

    if not allowed:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=(
                f"Too many registration attempts. "
                f"Please try again in {retry_after} seconds."
            ),
            headers={"Retry-After": str(retry_after)},
        )

    submitted_role = (payload.role or "").strip()

    # Prevent public Administrator registration.
    if submitted_role.lower() in {
        "administrator",
        "admin",
        "superadmin",
    }:
        db.add(
            AdminAuditLog(
                admin_user_id=None,
                target_user_id=None,
                action="UNAUTHORIZED_ADMIN_REG_ATTEMPT",
                details=(
                    f"Blocked public registration attempting "
                    f"privileged role '{submitted_role}' "
                    f"for email '{payload.email}'."
                ),
                ip_address=client_ip[:64],
            )
        )

        db.commit()

        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=(
                "Public registration cannot assign Administrator "
                "privileges. Select Staff or Faculty."
            ),
        )

    if submitted_role not in {"Faculty", "Staff"}:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Role must be Staff or Faculty.",
        )

    # Check email uniqueness.
    existing_email = _get_user_by_email(db, payload.email)

    if existing_email:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email address already exists.",
        )

    # Check username uniqueness.
    existing_username = (
        db.query(User)
        .filter(User.username.ilike(payload.username))
        .first()
    )

    if existing_username:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This username is already taken. Please choose another.",
        )

    now = datetime.utcnow()

    pre_otp_record = None
    if payload.email_otp_token:
        email_hash = email_lookup_hash(payload.email)
        pre_otp_record = (
            db.query(RegistrationEmailOTP)
            .filter(RegistrationEmailOTP.email_lookup_hash == email_hash)
            .with_for_update()
            .first()
        )
        token_hash = hash_token(payload.email_otp_token)
        if (
            not pre_otp_record
            or pre_otp_record.verified_at is None
            or pre_otp_record.used_at is not None
            or pre_otp_record.expires_at <= now
            or not pre_otp_record.verification_token_hash
            or not hmac.compare_digest(token_hash, pre_otp_record.verification_token_hash)
        ):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Email OTP verification has expired or is invalid. Please verify your email again.",
            )

    # All new registrations require Administrator approval.
    new_user = User(
        username=payload.username,
        email=payload.email,
        full_name=payload.full_name,
        mobile_number=payload.mobile_number,
        gender=payload.gender,
        date_of_birth=payload.date_of_birth,
        password_hash=hash_password(payload.password),
        role="Staff",
        requested_role=submitted_role,
        department=payload.department,
        designation_or_course=payload.designation_or_course,
        address=payload.address,
        employee_or_student_id=payload.employee_or_student_id,
        account_status="Pending",
        status_reason="Awaiting Administrator review",
        is_active=False,
        is_email_verified=bool(pre_otp_record is not None),
    )

    email_sent = False

    try:
        db.add(new_user)
        db.flush()

        # Registration audit log.
        db.add(
            AdminAuditLog(
                admin_user_id=None,
                target_user_id=new_user.id,
                action="NEW_REGISTRATION",
                details=(
                    f"New registration submitted by "
                    f"'{new_user.username}' requesting "
                    f"'{submitted_role}' ({new_user.department})."
                ),
                ip_address=client_ip[:64],
            )
        )

        if pre_otp_record is not None:
            pre_otp_record.used_at = now
            db.commit()
            db.refresh(new_user)

            if settings.smtp_configured:
                sent, _ = send_transactional_email(
                    new_user.email,
                    "NIELIT Smart Centre — Registration Request Received",
                    (
                        f"Hello {new_user.full_name},\n\n"
                        "Your registration request has been submitted successfully and your email address is verified.\n\n"
                        f"Username: @{new_user.username}\n"
                        f"Employee ID: {new_user.employee_or_student_id}\n"
                        f"Requested role: {submitted_role}\n"
                        f"Department: {new_user.department}\n"
                        "Request status: Pending Administrator approval.\n\n"
                        "You will be able to sign in once a NIELIT Administrator reviews and approves your account.\n\n"
                        "NIELIT Bhubaneswar Smart Centre"
                    ),
                )
                email_sent = sent

        elif settings.smtp_configured:
            otp = generate_email_otp()

            otp_record = EmailOTP(
                user_id=new_user.id,
                otp_hash=hash_email_otp(new_user.id, otp),
                attempts=0,
                expires_at=now + timedelta(minutes=5),
                last_sent_at=now,
                used_at=None,
            )

            db.add(otp_record)

            # Save registration and OTP before sending email.
            db.commit()
            db.refresh(new_user)

            sent, _ = send_transactional_email(
                new_user.email,
                "NIELIT Smart Centre - Registration Received & Email Verification",
                (
                    f"Hello {new_user.full_name},\n\n"
                    "Your registration request has been received successfully.\n\n"
                    f"Requested role: {submitted_role}\n"
                    "Request status: Pending Administrator approval.\n\n"
                    "Thank you for registering with NIELIT "
                    "Bhubaneswar Smart Centre.\n\n"
                    f"Your email verification code is: {otp}\n\n"
                    "This code expires in 5 minutes. "
                    "Maximum attempts: 5.\n\n"
                    "Please note that email verification does not activate "
                    "your account. Your account will be activated only "
                    "after Administrator approval.\n\n"
                    "NIELIT Bhubaneswar Smart Centre"
                ),
            )

            email_sent = sent

            # Invalidate OTP if email delivery fails.
            if not sent:
                otp_record.used_at = datetime.utcnow()
                db.commit()

        else:
            db.commit()
            db.refresh(new_user)

    except HTTPException:
        db.rollback()
        raise

    except Exception as exc:
        db.rollback()

        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to register account: {str(exc)}",
        )

    if pre_otp_record is not None:
        message = (
            "Registration request submitted successfully! Confirmation email sent to your inbox. "
            "Your account is Pending Administrator approval."
            if email_sent
            else "Registration request submitted successfully! Your email is verified and your account is Pending Administrator approval."
        )
    elif email_sent:
        message = (
            "Registration submitted successfully! "
            "Please verify your email using the OTP sent to your inbox. "
            "Administrator approval is also required before signing in."
        )

    elif settings.smtp_configured:
        message = (
            "Registration submitted successfully, but the verification "
            "email could not be delivered. Please request a new OTP."
        )

    else:
        message = (
            "Registration submitted successfully! "
            "Your account is pending Administrator approval. "
            "Email verification is currently unavailable."
        )

    return RegisterResponse(
        message=message,
        account_status=new_user.account_status,
        email_verification_sent=email_sent,
        email_service_configured=settings.smtp_configured,
        user=UserProfileResponse.model_validate(new_user),
    )


# ============================================================
# LOGIN
# ============================================================

@router.post("/login", response_model=TokenResponse)
def login(
    payload: LoginRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
):
    client_ip = _get_client_ip(request)
    ident_key = payload.identifier.strip().lower()

    ip_allowed, ip_retry = auth_rate_limiter.is_allowed(
        f"login:ip:{client_ip}",
        settings.LOGIN_RATE_LIMIT_MAX_ATTEMPTS,
        settings.LOGIN_RATE_LIMIT_WINDOW_SECONDS,
    )

    if not ip_allowed:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=(
                f"Too many login attempts. "
                f"Please wait {ip_retry} seconds before retrying."
            ),
            headers={"Retry-After": str(ip_retry)},
        )

    acct_allowed, acct_retry = auth_rate_limiter.is_allowed(
        f"login:acct:{client_ip}:{ident_key}",
        settings.LOGIN_RATE_LIMIT_MAX_ATTEMPTS,
        settings.LOGIN_RATE_LIMIT_WINDOW_SECONDS,
    )

    if not acct_allowed:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=(
                f"Too many login attempts for this account. "
                f"Try again in {acct_retry} seconds."
            ),
            headers={"Retry-After": str(acct_retry)},
        )

    user = (
    db.query(User)
    .filter(
        (User.email_lookup_hash == email_lookup_hash(ident_key))
        | (User.username.ilike(ident_key))
    )
    .first()
)

    now = datetime.utcnow()

    if user and user.locked_until and user.locked_until > now:
        remaining = max(
            1,
            int((user.locked_until - now).total_seconds()),
        )

        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=(
                "Account temporarily locked due to repeated failed "
                "sign-ins. Try again in "
                f"{max(1, remaining // 60)} minute(s)."
            ),
            headers={"Retry-After": str(remaining)},
        )

    if not user:
        verify_password(payload.password, _DUMMY_HASH)

        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email/username or password.",
        )

    if not verify_password(payload.password, user.password_hash):
        user.failed_login_attempts = (
            user.failed_login_attempts or 0
        ) + 1

        if (
            user.failed_login_attempts
            >= settings.ACCOUNT_LOCKOUT_THRESHOLD
        ):
            user.locked_until = now + timedelta(
                minutes=settings.ACCOUNT_LOCKOUT_MINUTES
            )
            user.failed_login_attempts = 0

        db.commit()

        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email/username or password.",
        )

    account_status = (user.account_status or "Approved").strip()

    if account_status == "Pending":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=(
                "Your account registration is pending "
                "Administrator approval."
            ),
        )

    if account_status == "Rejected":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=(
                "Your account registration was rejected. "
                "Contact the NIELIT Administrator."
            ),
        )

    if account_status == "Suspended":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=(
                "Your account has been suspended. "
                "Contact the NIELIT Administrator."
            ),
        )

    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=(
                "This account is currently disabled. "
                "Contact the NIELIT Administrator."
            ),
        )

    if settings.smtp_configured and not user.is_email_verified:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Please verify your email address before signing in.",
        )

    if (user.role or "").strip().lower() not in {"administrator", "faculty", "staff"}:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Student accounts are not permitted to access this system.",
        )

    if needs_password_rehash(user.password_hash):
        user.password_hash = hash_password(payload.password)

    user.failed_login_attempts = 0
    user.locked_until = None
    user.last_login_at = now

    auth_rate_limiter.reset(
        f"login:acct:{client_ip}:{ident_key}"
    )

    raw_refresh = generate_secure_token(48)
    session_jti = generate_secure_token(24)

    refresh_days = (
        settings.REMEMBER_ME_EXPIRE_DAYS
        if payload.remember_me
        else settings.REFRESH_TOKEN_EXPIRE_DAYS
    )

    session_expires = now + timedelta(days=refresh_days)

    db_session = UserSession(
        user_id=user.id,
        token_jti=session_jti,
        refresh_token_hash=hash_token(raw_refresh),
        remember_me=payload.remember_me,
        expires_at=session_expires,
        ip_address=client_ip[:64],
        user_agent=(
            request.headers.get("User-Agent") or ""
        )[:255],
    )

    db.add(db_session)
    db.commit()
    db.refresh(user)

    access_token = create_access_token(
        subject=str(user.id),
        role=user.role,
        username=user.username,
        session_jti=session_jti,
    )

    _set_refresh_cookie(
        response,
        raw_refresh,
        payload.remember_me,
    )

    return TokenResponse(
        access_token=access_token,
        expires_in=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
        user=UserProfileResponse.model_validate(user),
    )


# ============================================================
# REFRESH TOKEN
# ============================================================

@router.post("/refresh", response_model=TokenResponse)
def refresh_access_token(
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
):
    raw_refresh = request.cookies.get(
        settings.REFRESH_COOKIE_NAME
    )

    if not raw_refresh:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Refresh session not found. Please sign in.",
        )

    now = datetime.utcnow()
    token_digest = hash_token(raw_refresh)

    db_session = (
        db.query(UserSession)
        .filter(
            UserSession.refresh_token_hash == token_digest
        )
        .first()
    )

    if (
        not db_session
        or db_session.revoked_at is not None
        or db_session.expires_at <= now
    ):
        _clear_refresh_cookie(response)

        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Your session has expired. Please sign in again.",
        )

    user = db.query(User).filter(
        User.id == db_session.user_id
    ).first()

    if (
        not user
        or not user.is_active
        or (user.account_status or "Approved") != "Approved"
        or (user.role or "").strip().lower() not in {"administrator", "faculty", "staff"}
    ):
        db_session.revoked_at = now
        db.commit()
        _clear_refresh_cookie(response)

        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Account is unavailable or not permitted to access this system.",
        )

    new_raw_refresh = generate_secure_token(48)
    new_jti = generate_secure_token(24)

    refresh_days = (
        settings.REMEMBER_ME_EXPIRE_DAYS
        if db_session.remember_me
        else settings.REFRESH_TOKEN_EXPIRE_DAYS
    )

    db_session.refresh_token_hash = hash_token(new_raw_refresh)
    db_session.token_jti = new_jti
    db_session.expires_at = now + timedelta(days=refresh_days)

    db.commit()

    access_token = create_access_token(
        subject=str(user.id),
        role=user.role,
        username=user.username,
        session_jti=new_jti,
    )

    _set_refresh_cookie(
        response,
        new_raw_refresh,
        db_session.remember_me,
    )

    return TokenResponse(
        access_token=access_token,
        expires_in=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
        user=UserProfileResponse.model_validate(user),
    )


# ============================================================
# LOGOUT
# ============================================================

@router.post("/logout")
def logout(
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
):
    now = datetime.utcnow()

    raw_refresh = request.cookies.get(
        settings.REFRESH_COOKIE_NAME
    )

    if raw_refresh:
        token_digest = hash_token(raw_refresh)

        db_session = (
            db.query(UserSession)
            .filter(
                UserSession.refresh_token_hash == token_digest,
                UserSession.revoked_at.is_(None),
            )
            .first()
        )

        if db_session:
            db_session.revoked_at = now
            db.commit()

    _clear_refresh_cookie(response)

    return {
        "message": "Signed out successfully."
    }


# ============================================================
# CURRENT USER
# ============================================================

@router.get("/me", response_model=UserProfileResponse)
def get_me(
    current_user: User = Depends(get_current_user),
):
    return UserProfileResponse.model_validate(current_user)


# ============================================================
# FORGOT PASSWORD
# ============================================================

@router.post("/forgot-password")
def forgot_password(
    payload: ForgotPasswordRequest,
    request: Request,
    db: Session = Depends(get_db),
):
    client_ip = _get_client_ip(request)

    allowed, retry_after = auth_rate_limiter.is_allowed(
        f"forgot:{client_ip}",
        5,
        300,
    )

    if not allowed:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=(
                f"Too many password reset requests. "
                f"Try again in {retry_after} seconds."
            ),
            headers={"Retry-After": str(retry_after)},
        )

    if not settings.smtp_configured:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=(
                "Automated email delivery is not configured "
                "on this server. Please contact the NIELIT "
                "Bhubaneswar Administrator to reset your password."
            ),
        )

    clean_email = payload.email.strip()

    user = _get_user_by_email(db, clean_email)


    if user and user.is_active:
        now = datetime.utcnow()

        db.query(AuthToken).filter(
            AuthToken.user_id == user.id,
            AuthToken.token_type == "password_reset",
            AuthToken.used_at.is_(None),
        ).update({"used_at": now})

        raw_token = generate_secure_token(32)

        token_record = AuthToken(
            user_id=user.id,
            token_type="password_reset",
            token_hash=hash_token(raw_token),
            expires_at=now + timedelta(minutes=30),
        )

        db.add(token_record)
        db.commit()

        reset_link = (
            f"{settings.FRONTEND_URL}/reset-password"
            f"?token={raw_token}"
        )

        email_body = (
            f"Hello {user.full_name},\n\n"
            "We received a request to reset your password "
            "for the NIELIT Smart Centre Management System.\n"
            "Use the secure link below (valid for 30 minutes):\n\n"
            f"{reset_link}\n\n"
            "If you did not request this, you can safely ignore "
            "this message.\n"
            "— NIELIT Bhubaneswar Smart Centre"
        )

        sent, msg = send_transactional_email(
            user.email,
            "NIELIT Smart Centre — Password Reset Request",
            email_body,
        )

        if not sent:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail=msg,
            )

    return {
        "sent": True,
        "message": (
            "If an active account matches that email address, "
            "password reset instructions have been sent."
        ),
    }


# ============================================================
# RESET PASSWORD
# ============================================================

@router.post("/reset-password")
def reset_password(
    payload: ResetPasswordRequest,
    request: Request,
    db: Session = Depends(get_db),
):
    client_ip = _get_client_ip(request)

    allowed, retry_after = auth_rate_limiter.is_allowed(
        f"reset:{client_ip}",
        10,
        300,
    )

    if not allowed:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=(
                f"Too many requests. "
                f"Please try again in {retry_after} seconds."
            ),
            headers={"Retry-After": str(retry_after)},
        )

    now = datetime.utcnow()
    digest = hash_token(payload.token.strip())

    record = (
        db.query(AuthToken)
        .filter(
            AuthToken.token_hash == digest,
            AuthToken.token_type == "password_reset",
        )
        .first()
    )

    if (
        not record
        or record.used_at is not None
        or record.expires_at <= now
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This password reset token is invalid or has expired.",
        )

    user = (
        db.query(User)
        .filter(User.id == record.user_id)
        .first()
    )

    if not user or not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unable to reset password for this account.",
        )

    user.password_hash = hash_password(payload.new_password)
    user.failed_login_attempts = 0
    user.locked_until = None
    record.used_at = now

    # Revoke all existing sessions after password reset.
    db.query(UserSession).filter(
        UserSession.user_id == user.id,
        UserSession.revoked_at.is_(None),
    ).update({"revoked_at": now})

    db.commit()

    return {
        "message": (
            "Your password has been reset successfully. "
            "Please sign in."
        )
    }


# ============================================================
# LEGACY EMAIL-LINK VERIFICATION
# Retained for compatibility with previously issued links.
# ============================================================

@router.post("/verify-email")
def verify_email(
    payload: VerifyEmailRequest,
    db: Session = Depends(get_db),
):
    now = datetime.utcnow()
    digest = hash_token(payload.token.strip())

    record = (
        db.query(AuthToken)
        .filter(
            AuthToken.token_hash == digest,
            AuthToken.token_type == "email_verification",
        )
        .first()
    )

    if (
        not record
        or record.used_at is not None
        or record.expires_at <= now
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This verification link is invalid or has expired.",
        )

    user = (
        db.query(User)
        .filter(User.id == record.user_id)
        .first()
    )

    if not user:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Associated user account not found.",
        )

    user.is_email_verified = True
    record.used_at = now

    db.commit()

    return {
        "message": "Email address verified successfully."
    }


# ============================================================
# VERIFY EMAIL OTP
# ============================================================

@router.post("/verify-email-otp")
def verify_email_otp_endpoint(
    payload: VerifyEmailOTPRequest,
    request: Request,
    db: Session = Depends(get_db),
):
    client_ip = _get_client_ip(request)

    allowed, retry_after = auth_rate_limiter.is_allowed(
        f"email_otp_verify:{client_ip}",
        10,
        300,
    )

    if not allowed:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=(
                f"Too many verification attempts. "
                f"Try again in {retry_after} seconds."
            ),
            headers={"Retry-After": str(retry_after)},
        )

    now = datetime.utcnow()

    user = _get_user_by_email(db, payload.email)

    if not user:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or expired verification code.",
        )

    otp_record = (
        db.query(EmailOTP)
        .filter(EmailOTP.user_id == user.id)
        .with_for_update()
        .first()
    )

    if (
        not otp_record
        or otp_record.used_at is not None
        or otp_record.expires_at <= now
        or otp_record.attempts >= 5
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or expired verification code.",
        )

    if not verify_email_otp(
        user.id,
        payload.otp,
        otp_record.otp_hash,
    ):
        otp_record.attempts += 1
        db.commit()

        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or expired verification code.",
        )

    user.is_email_verified = True
    otp_record.used_at = now

    db.commit()

    auth_rate_limiter.reset(
        f"email_otp_verify:{client_ip}"
    )

    return {
        "message": "Email address verified successfully."
    }


# ============================================================
# LEGACY RESEND EMAIL VERIFICATION LINK
# ============================================================

@router.post("/resend-verification")
def resend_verification(
    payload: ResendVerificationRequest,
    request: Request,
    db: Session = Depends(get_db),
):
    client_ip = _get_client_ip(request)

    allowed, retry_after = auth_rate_limiter.is_allowed(
        f"verify_resend:{client_ip}",
        5,
        300,
    )

    if not allowed:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=(
                f"Too many verification requests. "
                f"Try again in {retry_after} seconds."
            ),
            headers={"Retry-After": str(retry_after)},
        )

    if not settings.smtp_configured:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=(
                "Email verification service is not configured "
                "on this server. Contact the NIELIT Administrator."
            ),
        )

    clean_email = payload.email.strip()

    user = _get_user_by_email(db, clean_email)

    if user and user.is_active and not user.is_email_verified:
        now = datetime.utcnow()
        raw_token = generate_secure_token(32)

        db.add(
            AuthToken(
                user_id=user.id,
                token_type="email_verification",
                token_hash=hash_token(raw_token),
                expires_at=now + timedelta(hours=24),
            )
        )

        db.commit()

        verify_link = (
            f"{settings.FRONTEND_URL}/verify-email"
            f"?token={raw_token}"
        )

        sent, msg = send_transactional_email(
            user.email,
            "NIELIT Smart Centre — Verify Your Email",
            (
                f"Hello {user.full_name},\n\n"
                "Verify your email address using this link:\n\n"
                f"{verify_link}\n\n"
                "— NIELIT Bhubaneswar Smart Centre"
            ),
        )

        if not sent:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail=msg,
            )

    return {
        "sent": True,
        "message": (
            "If your account requires email verification, "
            "a verification link has been sent."
        ),
    }


# ============================================================
# RESEND EMAIL OTP
# ============================================================

@router.post("/resend-email-otp")
def resend_email_otp(
    payload: ResendEmailOTPRequest,
    request: Request,
    db: Session = Depends(get_db),
):
    client_ip = _get_client_ip(request)

    allowed, retry_after = auth_rate_limiter.is_allowed(
        f"email_otp_resend:{client_ip}",
        5,
        300,
    )

    if not allowed:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=(
                f"Too many OTP requests. "
                f"Try again in {retry_after} seconds."
            ),
            headers={"Retry-After": str(retry_after)},
        )

    if not settings.smtp_configured:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Email service is not configured.",
        )

    user = _get_user_by_email(db, payload.email)

    generic_response = {
        "sent": True,
        "message": (
            "If your account requires email verification, "
            "a verification code has been sent."
        ),
    }

    if not user or user.is_email_verified:
        return generic_response

    if str(user.account_status or "").strip().lower() in {
        "rejected",
        "suspended",
    }:
        return generic_response

    now = datetime.utcnow()

    otp_record = (
        db.query(EmailOTP)
        .filter(EmailOTP.user_id == user.id)
        .with_for_update()
        .first()
    )

    # 60-second resend cooldown.
    if otp_record:
        cooldown_end = (
            otp_record.last_sent_at + timedelta(seconds=60)
        )

        if now < cooldown_end:
            retry_after = max(
                1,
                int((cooldown_end - now).total_seconds()) + 1,
            )

            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=(
                    f"Please wait {retry_after} seconds "
                    "before requesting another OTP."
                ),
                headers={"Retry-After": str(retry_after)},
            )

    otp = generate_email_otp()
    otp_hash = hash_email_otp(user.id, otp)

    if otp_record:
        otp_record.otp_hash = otp_hash
        otp_record.attempts = 0
        otp_record.expires_at = now + timedelta(minutes=5)
        otp_record.last_sent_at = now
        otp_record.used_at = None

    else:
        otp_record = EmailOTP(
            user_id=user.id,
            otp_hash=otp_hash,
            attempts=0,
            expires_at=now + timedelta(minutes=5),
            last_sent_at=now,
            used_at=None,
        )

        db.add(otp_record)

    try:
        db.commit()

    except Exception:
        db.rollback()

        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Unable to generate verification code.",
        )

    sent, _ = send_transactional_email(
        user.email,
        "NIELIT Smart Centre - Email Verification Code",
        (
            f"Hello {user.full_name},\n\n"
            f"Your email verification code is: {otp}\n\n"
            "This code expires in 5 minutes and can only be used once.\n"
            "You have a maximum of 5 verification attempts.\n\n"
            "NIELIT Bhubaneswar Smart Centre"
        ),
    )

    if not sent:
        otp_record.used_at = datetime.utcnow()
        db.commit()

        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=(
                "Unable to send verification email. "
                "Please try again later."
            ),
        )

    return generic_response

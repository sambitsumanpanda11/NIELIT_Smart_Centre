
from datetime import datetime
from math import ceil
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.core.deps import require_admin
from app.core.encryption import email_lookup_hash
from app.database import get_db
from app.models.database_models import AdminAuditLog, RegistrationEmailOTP, User, UserSession
from app.schemas.auth_schema import (
    AdminUserUpdateRequest,
    AuditLogResponse,
    PaginatedUsersResponse,
    UserProfileResponse,
    UserStatsResponse,
    UserStatusActionRequest,
)
from app.services.email_service import send_transactional_email


router = APIRouter(
    prefix="/users",
    tags=["User Management (Admin)"],
    dependencies=[Depends(require_admin)],
)


def _client_ip(request: Request) -> str:
    forwarded = request.headers.get("X-Forwarded-For")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


def _log_admin_action(
    db: Session,
    admin_user: User,
    target_user_id: Optional[int],
    action: str,
    details: str,
    ip_address: str,
) -> None:
    db.add(
        AdminAuditLog(
            admin_user_id=admin_user.id,
            target_user_id=target_user_id,
            action=action,
            details=details,
            ip_address=ip_address[:64],
        )
    )


def _revoke_user_sessions(db: Session, user_id: int) -> None:
    now = datetime.utcnow()

    db.query(UserSession).filter(
        UserSession.user_id == user_id,
        UserSession.revoked_at.is_(None),
    ).update({"revoked_at": now})


def _compute_stats(db: Session) -> UserStatsResponse:
    total = db.query(User).count()

    active = (
        db.query(User)
        .filter(
            User.account_status == "Approved",
            User.is_active.is_(True),
        )
        .count()
    )

    pending = (
        db.query(User)
        .filter(User.account_status == "Pending")
        .count()
    )

    suspended = (
        db.query(User)
        .filter(User.account_status == "Suspended")
        .count()
    )

    rejected = (
        db.query(User)
        .filter(User.account_status == "Rejected")
        .count()
    )

    return UserStatsResponse(
        total_users=total,
        active_users=active,
        pending_approvals=pending,
        suspended_users=suspended,
        rejected_users=rejected,
    )


# ---------------------------------------------------------
# LIST USERS
# Encrypted name and email are searched in Python after
# SQLAlchemy decrypts the database values.
# ---------------------------------------------------------

@router.get("", response_model=PaginatedUsersResponse)
@router.get("/", response_model=PaginatedUsersResponse, include_in_schema=False)
def list_users(
    q: Optional[str] = Query(
        default=None,
        description="Search by name, email, username, or ID",
    ),
    role: Optional[str] = Query(default=None),
    department: Optional[str] = Query(default=None),
    account_status: Optional[str] = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=10, ge=1, le=100),
    db: Session = Depends(get_db),
):
    query = db.query(User)

    if role and role.strip() and role.lower() != "all":
        query = query.filter(User.role == role.strip())

    if department and department.strip() and department.lower() != "all":
        query = query.filter(User.department == department.strip())

    if account_status and account_status.strip() and account_status.lower() != "all":
        query = query.filter(
            User.account_status == account_status.strip()
        )

    # Retrieve users in strict ascending order of User ID (#1..#N).
    # TypeDecorator decrypts encrypted fields when ORM loads them.
    all_users = query.order_by(
        User.id.asc(),
    ).all()

    # Search decrypted fields in Python.
    if q and q.strip():
        term = q.strip().casefold()

        all_users = [
            user
            for user in all_users
            if (
                term in (user.full_name or "").casefold()
                or term in (user.email or "").casefold()
                or term in (user.username or "").casefold()
                or term in (
                    user.employee_or_student_id or ""
                ).casefold()
                or term in str(user.id)
            )
        ]

    # Calculate pagination after searching.
    total = len(all_users)
    total_pages = max(1, ceil(total / page_size))

    offset = (page - 1) * page_size
    users = all_users[offset:offset + page_size]

    return PaginatedUsersResponse(
        items=[
            UserProfileResponse.model_validate(user)
            for user in users
        ],
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
        stats=_compute_stats(db),
    )


# ---------------------------------------------------------
# ADMIN AUDIT LOGS
# ---------------------------------------------------------

@router.get("/audit-logs", response_model=List[AuditLogResponse])
def get_audit_logs(
    limit: int = Query(default=30, ge=1, le=200),
    user_id: Optional[int] = Query(default=None),
    db: Session = Depends(get_db),
):
    query = db.query(AdminAuditLog)

    if user_id is not None:
        query = query.filter(
            AdminAuditLog.target_user_id == user_id
        )

    rows = (
        query
        .order_by(
            AdminAuditLog.created_at.desc(),
            AdminAuditLog.id.desc(),
        )
        .limit(limit)
        .all()
    )

    user_ids = {
        row.admin_user_id
        for row in rows
        if row.admin_user_id
    } | {
        row.target_user_id
        for row in rows
        if row.target_user_id
    }

    user_map = {}

    if user_ids:
        users = db.query(User).filter(
            User.id.in_(user_ids)
        ).all()

        for user in users:
            user_map[user.id] = user.full_name

    return [
        AuditLogResponse(
            id=row.id,
            admin_user_id=row.admin_user_id,
            admin_name=(
                user_map.get(row.admin_user_id)
                if row.admin_user_id
                else "System / Public"
            ),
            target_user_id=row.target_user_id,
            target_name=(
                user_map.get(row.target_user_id)
                if row.target_user_id
                else None
            ),
            action=row.action,
            details=row.details,
            ip_address=row.ip_address,
            created_at=row.created_at,
        )
        for row in rows
    ]


# ---------------------------------------------------------
# GET USER BY ID
# ---------------------------------------------------------

@router.get("/{user_id}", response_model=UserProfileResponse)
def get_user_by_id(
    user_id: int,
    db: Session = Depends(get_db),
):
    user = db.query(User).filter(
        User.id == user_id
    ).first()

    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User not found.",
        )

    return UserProfileResponse.model_validate(user)


# ---------------------------------------------------------
# UPDATE USER
# ---------------------------------------------------------

@router.put("/{user_id}", response_model=UserProfileResponse)
def update_user(
    user_id: int,
    payload: AdminUserUpdateRequest,
    request: Request,
    db: Session = Depends(get_db),
    current_admin: User = Depends(require_admin),
):
    user = db.query(User).filter(
        User.id == user_id
    ).first()

    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User not found.",
        )

    updates = payload.model_dump(exclude_unset=True)

    if not updates:
        return UserProfileResponse.model_validate(user)

    # Prevent administrator from locking themselves out.
    if user.id == current_admin.id:

        if (
            "role" in updates
            and updates["role"] != "Administrator"
        ):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=(
                    "Administrators cannot revoke their own "
                    "Administrator role."
                ),
            )

        if (
            "account_status" in updates
            and updates["account_status"] != "Approved"
        ):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=(
                    "Administrators cannot suspend or deactivate "
                    "their own active account."
                ),
            )

    # Email uniqueness using HMAC lookup hash.
    # This works even when the email column is encrypted.
    if "email" in updates and updates["email"]:
        clean_email = str(
            updates["email"]
        ).strip().casefold()

        lookup_hash = email_lookup_hash(clean_email)

        conflict = (
            db.query(User)
            .filter(
                User.email_lookup_hash == lookup_hash,
                User.id != user.id,
            )
            .first()
        )

        if conflict:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=(
                    "Another user already uses this email address."
                ),
            )

        updates["email"] = clean_email

    # Username uniqueness check.
    if "username" in updates and updates["username"]:
        clean_username = updates["username"].strip()

        conflict = (
            db.query(User)
            .filter(
                User.username.ilike(clean_username),
                User.id != user.id,
            )
            .first()
        )

        if conflict:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=(
                    "Another user already uses this username."
                ),
            )

        updates["username"] = clean_username

    # Update fields without recording their sensitive values.
    changed_fields = []

    for field, value in updates.items():
        old_value = getattr(user, field)

        if old_value != value:
            changed_fields.append(field)
            setattr(user, field, value)

    # Account status handling.
    if "account_status" in updates:
        new_status = updates["account_status"]

        user.is_active = new_status == "Approved"
        user.reviewed_by = current_admin.id
        user.reviewed_at = datetime.utcnow()

        if new_status != "Approved":
            _revoke_user_sessions(db, user.id)

    audit_details = (
        "Updated fields: " + ", ".join(changed_fields)
        if changed_fields
        else "No field mutations"
    )

    _log_admin_action(
        db,
        admin_user=current_admin,
        target_user_id=user.id,
        action="UPDATE_USER",
        details=audit_details,
        ip_address=_client_ip(request),
    )

    db.commit()
    db.refresh(user)

    return UserProfileResponse.model_validate(user)


# ---------------------------------------------------------
# APPROVE USER
# ---------------------------------------------------------

@router.post("/{user_id}/approve", response_model=UserProfileResponse)
def approve_user(
    user_id: int,
    request: Request,
    payload: Optional[UserStatusActionRequest] = None,
    db: Session = Depends(get_db),
    current_admin: User = Depends(require_admin),
):
    user = db.query(User).filter(
        User.id == user_id
    ).first()

    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User not found.",
        )

    was_pending = user.account_status == "Pending"

    assigned_role = payload.assigned_role if payload else None

    if assigned_role:
        user.role = assigned_role
    elif user.requested_role in {"Faculty", "Staff"}:
        user.role = user.requested_role

    user.account_status = "Approved"
    user.is_active = True

    user.status_reason = (
        payload.status_reason if payload else None
    ) or "Approved by Administrator"

    user.reviewed_by = current_admin.id
    user.reviewed_at = datetime.utcnow()

    _log_admin_action(
        db,
        admin_user=current_admin,
        target_user_id=user.id,
        action="APPROVE_USER",
        details=f"Approved user #{user.id} with role '{user.role}'.",
        ip_address=_client_ip(request),
    )

    db.commit()
    db.refresh(user)

    # Send approval email only for a Pending -> Approved transition.
    # The account remains approved even if email delivery fails.
    if was_pending:
        sent, _ = send_transactional_email(
            user.email,
            "NIELIT Smart Centre - Account Approved",
            (
                f"Hello {user.full_name},\n\n"
                "Good news! Your registration request has been approved.\n\n"
                f"Your assigned role is: {user.role}\n"
                "Your account is now active. You can sign in using "
                "your registered email address and password.\n\n"
                "Thank you for registering with NIELIT Bhubaneswar.\n\n"
                "NIELIT Bhubaneswar Smart Centre"
            ),
        )

    return UserProfileResponse.model_validate(user)


# ---------------------------------------------------------
# REJECT USER
# ---------------------------------------------------------

@router.post("/{user_id}/reject", response_model=UserProfileResponse)
def reject_user(
    user_id: int,
    request: Request,
    payload: Optional[UserStatusActionRequest] = None,
    db: Session = Depends(get_db),
    current_admin: User = Depends(require_admin),
):
    user = db.query(User).filter(
        User.id == user_id
    ).first()

    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User not found.",
        )

    if user.id == current_admin.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot reject your own account.",
        )

    reason = (
        payload.status_reason if payload else None
    ) or "Application rejected by Administrator"

    user.account_status = "Rejected"
    user.is_active = False
    user.status_reason = reason
    user.reviewed_by = current_admin.id
    user.reviewed_at = datetime.utcnow()

    _revoke_user_sessions(db, user.id)

    _log_admin_action(
        db,
        admin_user=current_admin,
        target_user_id=user.id,
        action="REJECT_USER",
        details=f"Rejected user #{user.id}.",
        ip_address=_client_ip(request),
    )

    db.commit()
    db.refresh(user)

    return UserProfileResponse.model_validate(user)


# ---------------------------------------------------------
# SUSPEND USER
# ---------------------------------------------------------

@router.post("/{user_id}/suspend", response_model=UserProfileResponse)
def suspend_user(
    user_id: int,
    request: Request,
    payload: Optional[UserStatusActionRequest] = None,
    db: Session = Depends(get_db),
    current_admin: User = Depends(require_admin),
):
    user = db.query(User).filter(
        User.id == user_id
    ).first()

    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User not found.",
        )

    if user.id == current_admin.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot suspend your own account.",
        )

    reason = (
        payload.status_reason if payload else None
    ) or "Account suspended by Administrator"

    user.account_status = "Suspended"
    user.is_active = False
    user.status_reason = reason
    user.reviewed_by = current_admin.id
    user.reviewed_at = datetime.utcnow()

    _revoke_user_sessions(db, user.id)

    _log_admin_action(
        db,
        admin_user=current_admin,
        target_user_id=user.id,
        action="SUSPEND_USER",
        details=f"Suspended user #{user.id}.",
        ip_address=_client_ip(request),
    )

    db.commit()
    db.refresh(user)

    return UserProfileResponse.model_validate(user)


# ---------------------------------------------------------
# ACTIVATE USER
# ---------------------------------------------------------

@router.post("/{user_id}/activate", response_model=UserProfileResponse)
def activate_user(
    user_id: int,
    request: Request,
    db: Session = Depends(get_db),
    current_admin: User = Depends(require_admin),
):
    user = db.query(User).filter(
        User.id == user_id
    ).first()

    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User not found.",
        )

    user.account_status = "Approved"
    user.is_active = True
    user.failed_login_attempts = 0
    user.locked_until = None

    user.status_reason = "Reactivated by Administrator"
    user.reviewed_by = current_admin.id
    user.reviewed_at = datetime.utcnow()

    _log_admin_action(
        db,
        admin_user=current_admin,
        target_user_id=user.id,
        action="ACTIVATE_USER",
        details=f"Activated user #{user.id}.",
        ip_address=_client_ip(request),
    )

    db.commit()
    db.refresh(user)

    return UserProfileResponse.model_validate(user)


# ---------------------------------------------------------
# DELETE USER
# ---------------------------------------------------------

def _compact_user_ids_and_sequence(db: Session) -> None:
    """
    Renumbers remaining users sequentially (1..N) in ascending order of ID
    and resets PostgreSQL `users_id_seq` so deleted user slots never leave permanent gaps.
    """
    remaining_ids = [
        row[0] for row in db.query(User.id).order_by(User.id.asc()).all()
    ]
    for target_id, old_id in enumerate(remaining_ids, start=1):
        if old_id != target_id:
            db.execute(
                text("UPDATE users SET id = :new_id WHERE id = :old_id"),
                {"new_id": target_id, "old_id": old_id},
            )

    max_id = len(remaining_ids)
    if max_id > 0:
        db.execute(
            text("SELECT setval(pg_get_serial_sequence('users', 'id'), :max_id, true)"),
            {"max_id": max_id},
        )
    else:
        db.execute(text("SELECT setval(pg_get_serial_sequence('users', 'id'), 1, false)"))


@router.delete("/{user_id}")
def delete_user(
    user_id: int,
    request: Request,
    db: Session = Depends(get_db),
    current_admin: User = Depends(require_admin),
):
    user = db.query(User).filter(
        User.id == user_id
    ).first()

    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User not found.",
        )

    if user.id == current_admin.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                "Administrators cannot delete their own account."
            ),
        )

    username_copy = user.username
    user_id_copy = user.id
    email_hash_copy = user.email_lookup_hash

    _log_admin_action(
        db,
        admin_user=current_admin,
        target_user_id=None,
        action="DELETE_USER",
        details=f"Deleted user #{user_id_copy} ({username_copy}).",
        ip_address=_client_ip(request),
    )

    if email_hash_copy:
        db.query(RegistrationEmailOTP).filter(
            RegistrationEmailOTP.email_lookup_hash == email_hash_copy
        ).delete(synchronize_session=False)

    db.delete(user)
    db.flush()
    _compact_user_ids_and_sequence(db)
    db.commit()
    db.expire_all()

    return {
        "message": (
            f"User '{username_copy}' permanently deleted and user IDs renumbered."
        )
    }

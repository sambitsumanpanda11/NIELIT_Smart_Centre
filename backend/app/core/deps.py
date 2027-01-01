from datetime import datetime
from typing import Callable, Optional

import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.core.security import decode_access_token
from app.database import get_db
from app.models.database_models import User, UserSession
from app.core.rbac import has_permission

bearer_scheme = HTTPBearer(auto_error=False)


def get_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    if not credentials or credentials.scheme.lower() != "bearer":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required. Please sign in.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    token = credentials.credentials
    try:
        payload = decode_access_token(token)
    except jwt.ExpiredSignatureError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session expired. Please refresh or sign in again.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    except jwt.InvalidTokenError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authentication token.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    if payload.get("type") != "access":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid token type.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    user_id_raw = payload.get("sub")
    token_jti = payload.get("jti")
    try:
        user_id = int(user_id_raw)
    except (TypeError, ValueError):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authentication subject.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    # Every access token must belong to an active database session.
    if not token_jti:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authentication session.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    session = (
        db.query(UserSession)
        .filter(
            UserSession.token_jti == token_jti,
            UserSession.user_id == user_id,
        )
        .first()
    )

    now = datetime.utcnow()

    if (
        not session
        or session.revoked_at is not None
        or session.expires_at <= now
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session has ended or been revoked. Please sign in again.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    
    user = db.query(User).filter(User.id == user_id).first()
    if not user or not user.is_active or (user.account_status or "Approved") != "Approved":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User account is unavailable, unapproved, or suspended.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    if (user.role or "").strip().lower() not in {"administrator", "faculty", "staff"}:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Student accounts are not permitted to access this system.",
        )

    return user

def require_permission(permission: str) -> Callable[[User], User]:
    """
    Create a FastAPI dependency that checks a user's RBAC permission.
    Authentication and account/session validation remain handled by
    get_current_user().
    """
    if not permission or not permission.strip():
        raise ValueError("Permission name cannot be empty.")

    def _permission_checker(
        current_user: User = Depends(get_current_user),
    ) -> User:
        if not has_permission(current_user.role, permission):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You do not have permission to perform this action.",
            )

        return current_user

    return _permission_checker


def require_roles(*allowed_roles: str) -> Callable[[User], User]:
    normalized_allowed = {r.strip().lower() for r in allowed_roles}

    def _role_checker(current_user: User = Depends(get_current_user)) -> User:
        if (current_user.role or "").strip().lower() not in normalized_allowed:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Insufficient permissions to perform this action.",
            )
        return current_user

    return _role_checker


require_authenticated = get_current_user
require_admin = require_roles("Administrator")
require_faculty_or_admin = require_roles("Administrator", "Faculty")
require_staff_faculty_or_admin = require_roles("Administrator", "Faculty", "Staff")

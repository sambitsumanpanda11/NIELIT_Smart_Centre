"""
Central role-based access control (RBAC) permission registry.

Roles currently supported:
- Administrator
- Faculty
- Staff

Student accounts remain excluded from protected application access.
"""

ROLE_PERMISSIONS = {
    "administrator": {"*"},

    "faculty": {
        # Operational information
        "dashboard:read",
        "rooms:read",
        "equipment:read",
        "courses:read",
        "batches:read",
        "faculty:read",
        "schedules:read",
        "utilisation:read",

        # Analytics
        "analytics:read",
        "analytics:export",

        # Student and attendance information
        "student_registry:read",
        "student_registry:manage",
        "attendance:read",
        "attendance:logs",
        "attendance:report",

        # Scheduling and biometrics
        "scheduling:read",
        "scheduling:manage",
        "biometrics:punch",

        # Notifications
        "alerts:read",
    },

    "staff": {
        # Operational information (view-only)
        "dashboard:read",
        "rooms:read",
        "equipment:read",
        "courses:read",
        "batches:read",
        "faculty:read",
        "schedules:read",
        "utilisation:read",

        # Analytics (view-only)
        "analytics:read",

        # Notifications (view-only)
        "alerts:read",
    },
}


def normalize_role(role: str | None) -> str:
    """Normalize a role for consistent permission checks."""
    return (role or "").strip().casefold()


def has_permission(role: str | None, permission: str) -> bool:
    """Return whether a role has the requested permission."""
    normalized_role = normalize_role(role)
    normalized_permission = permission.strip().casefold()

    if not normalized_role or not normalized_permission:
        return False

    permissions = ROLE_PERMISSIONS.get(normalized_role, set())

    return "*" in permissions or normalized_permission in permissions

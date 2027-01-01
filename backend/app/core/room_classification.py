"""
Single backend source of truth for teaching vs non-teaching room classification.
Mirrored in frontend/src/utils/roomClassification.js — kept in sync by
backend/tests/test_room_classification_sync.py.
"""

from typing import Optional

NON_TEACHING_ROOM_TYPES = frozenset({
    "lounge",
    "administrative",
    "lobby",
    "incubation",
    "seminar hall",
    "auditorium",
    "infrastructure",
    "auxiliary",
})

COMMON_AREA_ROOM_TYPES = frozenset({
    "lobby",
})


def normalize_room_type(room_type: Optional[str]) -> str:
    return (room_type or "").strip().lower()


def is_teaching_room(room_type: Optional[str]) -> bool:
    return normalize_room_type(room_type) not in NON_TEACHING_ROOM_TYPES


def is_common_area(room_type: Optional[str]) -> bool:
    return normalize_room_type(room_type) in COMMON_AREA_ROOM_TYPES


def format_room_capacity_label(room_type: Optional[str], capacity: Optional[int]) -> str:
    if is_common_area(room_type):
        return "Common area"
    cap = max(0, int(capacity or 0))
    return f"Capacity: {cap} seats"

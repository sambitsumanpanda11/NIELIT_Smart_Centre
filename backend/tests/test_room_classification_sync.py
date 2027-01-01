"""Verify frontend & backend room-type lists stay identical and test non-teaching rules."""

import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend"))

from app.core.room_classification import (
    COMMON_AREA_ROOM_TYPES,
    NON_TEACHING_ROOM_TYPES,
    format_room_capacity_label,
    is_teaching_room,
)


def _extract_js_array(src: str, const_name: str) -> set[str]:
    m = re.search(rf"export const {const_name} = Object\.freeze\(\[(.*?)\]\);", src, re.DOTALL)
    assert m, f"Could not find {const_name} in roomClassification.js"
    return set(re.findall(r"['\"]([^'\"]+)['\"]", m.group(1)))


def test_frontend_and_backend_lists_match():
    js_src = (ROOT / "frontend" / "src" / "utils" / "roomClassification.js").read_text(encoding="utf-8")
    js_nt = _extract_js_array(js_src, "NON_TEACHING_ROOM_TYPES")
    js_ca = _extract_js_array(js_src, "COMMON_AREA_ROOM_TYPES")
    assert js_nt == set(NON_TEACHING_ROOM_TYPES), f"Mismatch! FE={js_nt} BE={set(NON_TEACHING_ROOM_TYPES)}"
    assert js_ca == set(COMMON_AREA_ROOM_TYPES), f"Mismatch! FE={js_ca} BE={set(COMMON_AREA_ROOM_TYPES)}"
    print("SYNC TEST PASS: frontend and backend room_type lists are identical.")


def test_all_five_non_teaching_rooms():
    cases = [
        ("Auditorium", 150, "Capacity: 150 seats"),
        ("Seminar Hall", 120, "Capacity: 120 seats"),
        ("Incubation", 25, "Capacity: 25 seats"),
        ("Lounge", 20, "Capacity: 20 seats"),
        ("Lobby", 0, "Common area"),
    ]
    for rtype, cap, label in cases:
        assert not is_teaching_room(rtype), f"{rtype} must be non-teaching"
        assert format_room_capacity_label(rtype, cap) == label
    for rtype in ("Classroom", "Computer Lab", "IoT Lab", "Lab"):
        assert is_teaching_room(rtype), f"{rtype} must remain teaching"
    print("ROOM CLASSIFICATION TEST PASS: all 5 non-teaching + 4 teaching types verified.")


if __name__ == "__main__":
    test_frontend_and_backend_lists_match()
    test_all_five_non_teaching_rooms()

/**
 * Single frontend source of truth for teaching vs non-teaching room classification.
 * Mirrors backend/app/core/room_classification.py — verified by
 * backend/tests/test_room_classification_sync.py.
 */

export const NON_TEACHING_ROOM_TYPES = Object.freeze([
  'lounge',
  'administrative',
  'lobby',
  'incubation',
  'seminar hall',
  'auditorium',
  'infrastructure',
  'auxiliary',
]);

export const COMMON_AREA_ROOM_TYPES = Object.freeze([
  'lobby',
]);

const NON_TEACHING_SET = new Set(NON_TEACHING_ROOM_TYPES);
const COMMON_AREA_SET = new Set(COMMON_AREA_ROOM_TYPES);

export function normalizeRoomType(roomType) {
  return String(roomType ?? '').trim().toLowerCase();
}

export function isTeachingRoom(roomType) {
  return !NON_TEACHING_SET.has(normalizeRoomType(roomType));
}

export function isCommonArea(roomType) {
  return COMMON_AREA_SET.has(normalizeRoomType(roomType));
}

export function getRoomCapacityLabel(roomType, capacity) {
  if (isCommonArea(roomType)) {
    return 'Common area';
  }
  const cap = Math.max(0, Math.floor(Number(capacity) || 0));
  return `Capacity: ${cap} seats`;
}

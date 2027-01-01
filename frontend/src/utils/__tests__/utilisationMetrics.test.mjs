import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeDashboardUtilisation,
  getCurrentWeekMonFriIST,
  isTeachingLab,
} from '../utilisationMetrics.js';

test('getCurrentWeekMonFriIST returns Monday to Friday for IST dates including Sunday', () => {
  // Sunday 2026-12-27 IST -> Mon 2026-12-21 .. Fri 2026-12-25
  const sun = new Date('2026-12-27T08:00:00Z');
  const range = getCurrentWeekMonFriIST(sun);
  assert.equal(range.startDate, '2026-12-21');
  assert.equal(range.endDate, '2026-12-25');
});

test('isTeachingLab includes Computer Lab, IoT Lab, and Lab (Drone Lab), excludes Classroom & non-teaching', () => {
  assert.equal(isTeachingLab('Computer Lab'), true);
  assert.equal(isTeachingLab('IoT Lab'), true);
  assert.equal(isTeachingLab('Lab'), true);
  assert.equal(isTeachingLab('Classroom'), false);
  assert.equal(isTeachingLab('Lobby'), false);
  assert.equal(isTeachingLab('Infrastructure'), false);
});

test('returns unavailable on failed load', () => {
  const res = computeDashboardUtilisation(null, { error: 'Network error' });
  assert.equal(res.state, 'unavailable');
  assert.equal(res.overall, null);
});

test('returns no_data when has_data is false (never 0%)', () => {
  const res = computeDashboardUtilisation(
    { has_data: false, start_date: '2026-12-21', end_date: '2026-12-25', total_rooms: 8, rooms: [] },
    { todayIST: '2026-12-27' }
  );
  assert.equal(res.state, 'no_data');
  assert.equal(res.overall, null);
});

test('computes weighted total_scheduled / total_available matching Analytics (all 6 labs) and marks future dates Planned', () => {
  const live = {
    has_data: true,
    start_date: '2026-10-01',
    end_date: '2027-01-10',
    total_rooms: 8,
    total_scheduled_hours: 36,
    total_available_hours: 3072,
    overall_utilisation_percentage: 1.17,
    rooms: [
      { room_type: 'Classroom', scheduled_hours: 7, available_hours: 384 },
      { room_type: 'Classroom', scheduled_hours: 2, available_hours: 384 },
      { room_type: 'Computer Lab', scheduled_hours: 12, available_hours: 384 },
      { room_type: 'Computer Lab', scheduled_hours: 7, available_hours: 384 },
      { room_type: 'Computer Lab', scheduled_hours: 5, available_hours: 384 },
      { room_type: 'Computer Lab', scheduled_hours: 0, available_hours: 384 },
      { room_type: 'IoT Lab', scheduled_hours: 0, available_hours: 384 },
      { room_type: 'Lab', scheduled_hours: 3, available_hours: 384 },
      // Non-teaching room must be ignored if ever present
      { room_type: 'Lobby', scheduled_hours: 100, available_hours: 100 },
    ],
  };
  const res = computeDashboardUtilisation(live, { todayIST: '2026-12-27' });
  assert.equal(res.state, 'ok');
  assert.equal(res.isPlanned, true);
  assert.equal(res.overall.percentage, 1.17);
  assert.equal(res.labs.count, 6);
  assert.equal(res.labs.scheduled, 27);
  assert.equal(res.labs.available, 2304);
  assert.equal(res.labs.percentage, 1.17);
  assert.equal(res.classrooms.count, 2);
  assert.equal(res.classrooms.scheduled, 9);
  assert.equal(res.classrooms.available, 768);
  assert.equal(res.classrooms.percentage, 1.17);
});

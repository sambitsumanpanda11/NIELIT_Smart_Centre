import test from 'node:test';
import assert from 'node:assert/strict';
import { isTeachingRoom, isCommonArea, getRoomCapacityLabel } from '../roomClassification.js';

test('All five non-teaching rooms are excluded from teaching rooms', () => {
  const nonTeaching = [
    ['Auditorium', 150, 'Capacity: 150 seats'],
    ['Seminar Hall', 120, 'Capacity: 120 seats'],
    ['Incubation', 25, 'Capacity: 25 seats'],
    ['Lounge', 20, 'Capacity: 20 seats'],
    ['Lobby', 0, 'Common area'],
  ];

  for (const [type, cap, expectedLabel] of nonTeaching) {
    assert.equal(isTeachingRoom(type), false, `${type} must not be a teaching room`);
    assert.equal(getRoomCapacityLabel(type, cap), expectedLabel);
  }
  assert.equal(isCommonArea('Lobby'), true);
  assert.equal(isCommonArea('Auditorium'), false);
});

test('Classrooms and labs remain teaching rooms', () => {
  for (const type of ['Classroom', 'Computer Lab', 'IoT Lab', 'Lab']) {
    assert.equal(isTeachingRoom(type), true, `${type} must remain a teaching room`);
  }
});

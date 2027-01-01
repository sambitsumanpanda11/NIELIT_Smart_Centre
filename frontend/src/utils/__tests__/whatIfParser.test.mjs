import test from 'node:test';
import assert from 'node:assert/strict';
import { parseWhatIfQuery } from '../whatIfParser.js';

test('parses batch expansion text query', () => {
  const res = parseWhatIfQuery('Add 3 new batches of 30 students');
  assert.equal(res.matched, true);
  assert.equal(res.fields.scenario, 'Batch Expansion');
  assert.equal(res.fields.new_batches, 3);
  assert.equal(res.fields.batch_size, 30);
});

test('parses word count and IoT lab type', () => {
  const res = parseWhatIfQuery('Add two batches of 25 students for IoT');
  assert.equal(res.matched, true);
  assert.equal(res.fields.new_batches, 2);
  assert.equal(res.fields.batch_size, 25);
  assert.equal(res.fields.required_room_type, 'IoT Lab');
});

test('parses add-a-lab query', () => {
  const res = parseWhatIfQuery('What if we add one 30-seat computer lab?');
  assert.equal(res.matched, true);
  assert.equal(res.fields.scenario, 'Infrastructure Capital Expansion');
  assert.equal(res.fields.new_room_capacity, 30);
  assert.equal(res.fields.new_room_type, 'Computer Lab');
});

test('returns unmatched for unknown text', () => {
  const res = parseWhatIfQuery('hello world');
  assert.equal(res.matched, false);
});

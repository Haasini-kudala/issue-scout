const test = require('node:test');
const assert = require('node:assert/strict');
const {analyze} = require('../scout.js');
const sample = require('../sample.js');
test('the built-in example preserves evidence, including both ways to spot work', () => {
  const results = analyze(sample);
  const lookup = n => results.find(r=>r.number === n);
  assert.equal(lookup(4835).status,'clear');
  assert.equal(lookup(4832).status,'review');
  assert.match(lookup(4832).claim.url, /#issuecomment-8026869837$/);
  assert.equal(lookup(4771).status,'taken');
  assert.deepEqual(lookup(4771).prs.map(p=>p.number),[4772]);
  assert.ok(lookup(4771).assignees.length);
  assert.deepEqual(results.map(r=>r.status),['clear','review','taken','clear','taken','taken']);
});

const test = require('node:test');
const assert = require('node:assert/strict');
const {analyze} = require('../scout.js');

const repo = 'vacanza/holidays';
const issue = {number: 4771, title: 'Invalid date slices', assignees: [], comments: 0};
const pr = {number: 4772, title: 'Validate holiday slices', state: 'open'};
const scan = (body, fields = {}, complete = true) =>
  analyze({repo, issues: [{...issue, ...fields}], pulls: [{...pr, body}], complete})[0];

test('unassigned #4771 may already have multiple PRs, deduplicated by number', () => {
  const [result] = analyze({
    repo, issues: [issue], complete: true,
    pulls: [
      {...pr, body: 'See #4771.\nFixes #4771\nSee #4771 again.'},
      {...pr, number: 4773, body: 'Closes: Vacanza/HOLIDAYS#4771'},
      {...pr, number: 4774, state: 'closed', body: 'Resolves #4771'}
    ]
  });
  assert.equal(result.status, 'taken');
  assert.deepEqual(result.prs.map(p => p.number), [4772, 4773]);
});

test('same-repo links, mention vs closing language', () => {
  assert.equal(scan('Related to #4771.').status, 'review');
  assert.equal(scan('See https://github.com/vacanza/holidays/issues/4771').status, 'review');
  assert.equal(scan('Resolves [this](https://github.com/vacanza/holidays/issues/4771)').status, 'taken');
  assert.equal(scan('**Fixes:** #4771').status, 'taken');
  assert.equal(scan('This does not fix #4771').status, 'review');
});

test('unrelated numbers and cross-repository references alone do not count', () => {
  for (const body of [
    'Fixes #47710 and #14771, port 4771, version 4771',
    'Fixes someone/holidays#4771',
    'Closes https://github.com/vacanza/another/issues/4771',
    'See [#4771](https://github.com/another/project/issues/4771)',
    'https://example.com/#4771',
    'Fixes #4771abc'
  ]) assert.equal(scan(body).status, 'clear', body);
});

test('ignore code samples, template comments and quoted posts', () => {
  for (const body of [
    'Use ' + '\x60Fixes #4771\x60',
    '~~~python\nFixes #4771\n~~~',
    '\x60\x60\x60\n#4771\n\x60\x60\x60',
    '<!-- fixes #4771 -->',
    '> Fixes #4771'
  ]) assert.equal(scan(body).status, 'clear', body);
});

test('distinguish a contributor request from an assignment and return evidence', () => {
  const discussion = [{id: 341, user: {login: 'ava'}, body: 'I’d like to work on this issue.'}];
  const row = scan(null, {comments: 1, discussion, discussionComplete: true});
  assert.equal(row.status, 'review');
  assert.equal(row.claim.author, 'ava');
  assert.equal(row.claim.url, 'https://github.com/vacanza/holidays/issues/4771#issuecomment-341');
  assert.match(row.claim.excerpt, /work on this issue/);
  assert.equal(scan(null, {discussion, assignees: [{login: 'ava'}]}).status, 'taken');
});

test('skip quoted or negated claims and general discussion', () => {
  for (const body of [
    '> Please assign me\nCan you reproduce it?', 'Do not assign me', 'Is this still open?',
    'Is anyone working on this?', 'I am no longer working on this.'
  ]) {
    assert.equal(scan('', {discussion: [{body}], discussionComplete: true}).claim, null);
  }
});

test('claim heuristics catch contributor requests but ignore bot templates', () => {
  for (const body of [
    '/assign', 'Could you assign this issue to me?', 'Can I work on this?',
    'I’m interested in working on this.', 'I already opened a PR.'
  ]) {
    assert.equal(scan('', {discussion: [{body}], discussionComplete: true}).status, 'review', body);
    const bot = {user: {type: 'Bot'}, body};
    assert.equal(scan('', {discussion: [bot], discussionComplete: true}).status, 'clear', body);
  }
});

test('incomplete data cannot create a false green light', () => {
  assert.equal(scan('', {}, false).status, 'unknown');
  assert.equal(scan('', {comments: 6, discussionComplete: false}).status, 'unknown');
  assert.equal(scan('', {comments: 1}).status, 'unknown');
  assert.equal(scan('Closes #4771', {}, false).status, 'taken');
  assert.equal(scan('See #4771', {}, false).status, 'review');
});

test('preserve issue order, normalize labels, and check beginner tags separately', () => {
  const issues = [
    {...issue, labels: [{name: 'Good First Issue'}]},
    {...issue, number: 10, labels: ['beginner-friendly']},
    {...issue, number: 5, labels: ['Help wanted']}
  ];
  const before = structuredClone(issues);
  const rows = analyze({repo, issues, pulls: [{...pr, title: 'Resolves #10'}], complete: true});
  assert.deepEqual(rows.map(r => r.number), [4771, 10, 5]);
  assert.deepEqual(rows.map(r => r.beginner), [true, true, false]);
  assert.deepEqual(rows.map(r => r.status), ['clear', 'taken', 'clear']);
  assert.deepEqual(rows[0].labels, ['Good First Issue']);
  assert.deepEqual(issues, before);
});

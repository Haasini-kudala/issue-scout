'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { parseRepo, scan } = require('../github.js');

const issue = (number, extra = {}) => ({
  number, title: 'Calendar issue ' + number, state: 'open', comments: 0, assignees: [], ...extra
});
const pr = number => ({ number, title: 'Calendar fix', body: 'Fixes #4771', state: 'open' });
const response = (rows, headers = {}) => Response.json(rows, { headers });
const next = { link: '<https://api.github.com/unused>; rel="next"' };

test('parses repository slugs, clone URLs, issue lists and issue links', () => {
  for (const input of [
    '  vacanza/holidays ', 'github.com/vacanza/holidays.git',
    'https://github.com/vacanza/holidays/issues?q=is%3Aopen',
    'https://github.com/vacanza/holidays/issues/4771/#discussion'
  ]) assert.equal(parseRepo(input), 'vacanza/holidays');
  assert.equal(parseRepo('a/issues'), 'a/issues');
  assert.equal(parseRepo('Test-Org/.github'), 'Test-Org/.github');
});

test('rejects foreign hosts, credentials, traversal and malformed names', () => {
  for (const input of [
    null, '', 'abc', 'https://github.com.example.org/a/b', 'https://name:token@github.com/a/b',
    'foo/..', '../bar', 'foo/%2e%2e', '/tmp/x', 'abc/def/pull/10', 'bad user/repo',
    'a/b/issues/0', 'a/b/issues/2.4', 'a/b/issues/99999999999999999999', 'a/b/issues/-1'
  ]) assert.throws(() => parseRepo(input), /owner\/repo/);
});

test('an issue link checks that issue directly even when it has left the recent list', async () => {
  const paths = [];
  const result = await scan('https://github.com/vacanza/holidays/issues/4771#issuecomment-12', {
    fetchImpl: async url => {
      const path = new URL(url).pathname;
      paths.push(path);
      if (path.endsWith('/issues/4771')) return response(issue(4771, { comments: 1 }));
      if (path.endsWith('/pulls')) return response([pr(4773), pr(4772)]);
      if (path.endsWith('/comments')) return response([{ id: 12, body: 'Testing this now.' }]);
      throw new Error('Unexpected endpoint');
    }
  });
  assert.equal(result.target, 4771);
  assert.equal(result.repo, 'vacanza/holidays');
  assert.deepEqual(paths, [
    '/repos/vacanza/holidays/issues/4771',
    '/repos/vacanza/holidays/pulls',
    '/repos/vacanza/holidays/issues/4771/comments'
  ]);
  assert.deepEqual(result.issues.map(i => i.number), [4771]);
  assert.deepEqual(result.pulls.map(p => p.number), [4773, 4772]);
  assert.equal(result.issues[0].discussion[0].id, 12);
  assert.equal(result.issues[0].discussionComplete, true);
});

test('direct mode rejects pull requests, closed issues and missing issue numbers', async () => {
  const run = data => scan('a/b/issues/8', { fetchImpl: async () => data });
  assert.throws(() => parseRepo('https://github.com/a/b/pull/8'), /pull request/);
  await assert.rejects(run(response(issue(8, { pull_request: {} }))), /pull request/);
  await assert.rejects(run(response(issue(8, { state: 'closed' }))), /closed/);
  await assert.rejects(run(new Response('', { status: 404 })), /Issue not found/);
  await assert.rejects(run(response(issue(9))), /Unexpected issue/);
});

test('reads through mixed GitHub issue pages and keeps only the first 12 unique open issues', async () => {
  const calls = [];
  const result = await scan('vacanza/holidays', {
    fetchImpl: async (url, init) => {
      const { origin, pathname, searchParams } = new URL(url);
      assert.equal(origin, 'https://api.github.com');
      assert.equal(init.credentials, 'omit');
      assert.equal(searchParams.get('state'), 'open');
      calls.push(pathname);
      if (pathname.endsWith('/pulls')) {
        assert.equal(searchParams.get('sort'), 'updated');
        return response([pr(4773), pr(4772), { ...pr(4500), state: 'closed' }]);
      }
      if (searchParams.get('page') === '1') {
        return response([issue(4773, { pull_request: {} }), issue(4772, { pull_request: {} }),
          issue(4771), issue(4770, { state: 'closed' })], next);
      }
      return response(Array.from({ length: 15 }, (_, i) => issue(4771 - i)), next);
    }
  });
  assert.equal(calls.length, 3);
  assert.equal(result.target, null);
  assert.deepEqual(result.issues.map(i => i.number), Array.from({ length: 12 }, (_, i) => 4771 - i));
  assert.deepEqual(result.pulls.map(p => p.number), [4773, 4772]);
  assert.equal(result.complete, true);
  assert.deepEqual(result.warnings, []);
});

test('stops at 200 open PRs and flags an incomplete check', async () => {
  let pages = 0;
  const result = await scan('a/b', { fetchImpl: async url => {
    if (url.includes('/issues?')) return response([issue(1)]);
    const start = ++pages * 100;
    return response(Array.from({ length: 100 }, (_, i) => pr(start + i)), next);
  } });
  assert.equal(pages, 2);
  assert.equal(result.pulls.length, 200);
  assert.equal(result.complete, false);
  assert.match(result.warnings.join(' '), /200/);
});

test('partially failed scans keep the evidence available and mark missing checks', async () => {
  const result = await scan('a/b', { fetchImpl: async url => {
    if (url.includes('/issues?')) return response([issue(1, { comments: 1 }), issue(2, { comments: 1 })]);
    if (url.includes('/2/comments')) return response([{ body: 'May I take this?', user: { login: 'sam' } }]);
    return new Response('', { status: 502 });
  } });
  assert.equal(result.complete, false);
  assert.deepEqual(result.issues.map(i => i.discussionComplete), [false, true]);
  assert.equal(result.issues[1].discussion[0].user.login, 'sam');
  assert.equal(result.warnings.length, 2);
});

test('retrieves newest comments with bounded concurrency and skips assigned issues', async () => {
  let busy = 0;
  let max = 0;
  const result = await scan('a/b', { fetchImpl: async url => {
    if (url.includes('/issues?')) return response([
      issue(1, { comments: 103 }), issue(2, { comments: 2, assignees: [{ login: 'lee' }] }),
      ...[3, 4, 5, 6].map(n => issue(n, { comments: 1 }))
    ]);
    if (url.includes('/pulls?')) return response([]);
    assert.ok(!url.includes('/2/comments'));
    max = Math.max(max, ++busy);
    await new Promise(resolve => setImmediate(resolve));
    busy--;
    if (!url.includes('/1/comments')) return response([{ id: 1 }]);
    if (url.includes('page=2')) return response([{ id: 101 }, { id: 102 }, { id: 103 }]);
    return response(Array.from({ length: 100 }, (_, i) => ({ id: i + 1 })), next);
  } });
  const first = result.issues[0];
  assert.equal(max, 3);
  assert.equal(first.discussion.length, 100);
  assert.equal(first.discussion[0].id, 4);
  assert.equal(first.discussion.at(-1).id, 103);
  assert.equal(first.discussionComplete, false);
  assert.equal(result.issues[1].discussionComplete, false);
  assert.equal(result.issues[1].discussion.length, 0);
  assert.match(result.warnings.join(' '), /incomplete/);
});

test('respects rate limits and stops dispatching new requests', async () => {
  let calls = 0;
  const result = await scan('a/b', { fetchImpl: async () => {
    calls++;
    return response([issue(1, { comments: 7 })], { 'x-ratelimit-remaining': '0' });
  } });
  assert.equal(calls, 1);
  assert.equal(result.complete, false);
  assert.equal(result.issues[0].discussionComplete, false);
  assert.match(result.warnings.join(' '), /limited/);
  await assert.rejects(scan('a/b', { fetchImpl: async () => new Response('', { status: 429 }) }), /limited/);
});

test('honors cancellation, including during an optional discussion check', async () => {
  const controller = new AbortController();
  await assert.rejects(scan('a/b', {
    signal: controller.signal,
    fetchImpl: async url => {
      if (url.includes('/issues?')) return response([issue(1, { comments: 1 })]);
      if (url.includes('/comments?')) controller.abort();
      return response([]);
    }
  }), { name: 'AbortError' });
});

test('missing repositories and invalid JSON give actionable errors', async () => {
  await assert.rejects(scan('a/b', { fetchImpl: async () => new Response('', { status: 404 }) }), /public/);
  await assert.rejects(scan('a/b', { fetchImpl: async () => new Response('Unavailable') }), /Unexpected/);
});

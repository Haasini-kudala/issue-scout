// Public GitHub REST data only. The user input never determines the request host.
(function () {
  'use strict';

  const REPO_ERROR = 'Enter owner/repo or a public GitHub repository or issue URL.';
  const RATE_LIMIT = 'GitHub limited requests. Try again later.';
  const PAGE_SIZE = 100;
  const ISSUE_LIMIT = 12;

  function parseInput(input) {
    if (typeof input !== 'string') throw new Error(REPO_ERROR);
    const path = input.trim().split(/[?#]/, 1)[0]
      .replace(/^(?:https?:\/\/)?(?:www\.)?github\.com\//i, '')
      .replace(/\/$/, '');
    if (/^[^/]+\/[^/]+\/pull\/\d+/i.test(path)) {
      throw new Error('That link is a pull request. Enter owner/repo or an open issue link.');
    }
    const match = /^([^/]+)\/([^/]+)(?:\/issues(?:\/([1-9]\d*))?)?$/i.exec(path);
    if (!match) throw new Error(REPO_ERROR);
    const [, owner, name, number] = match;
    const repo = name.replace(/\.git$/i, '');
    const target = number ? Number(number) : null;
    if (!/^[a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?$/i.test(owner)
      || owner.includes('--')
      || (target !== null && !Number.isSafeInteger(target))
      || !/^[a-z0-9._-]{1,100}$/i.test(repo) || /^\.+$/.test(repo)) {
      throw new Error(REPO_ERROR);
    }
    return { repo: owner + '/' + repo, target };
  }

  function parseRepo(input) {
    return parseInput(input).repo;
  }

  async function scan(input, { signal, onProgress = () => {}, fetchImpl = fetch } = {}) {
    const { repo, target } = parseInput(input);
    const base = 'https://api.github.com/repos/' + repo + '/';
    const warnings = [];
    let limited = false;

    function checkAbort(error) {
      signal?.throwIfAborted();
      if (error?.name === 'AbortError') throw error;
    }

    async function page(path, number, order = '') {
      checkAbort();
      if (limited) throw new Error(RATE_LIMIT);
      const query = number ? '?per_page=' + PAGE_SIZE + '&page=' + number + order : '';
      const url = base + path + query;
      let response;
      try {
        response = await fetchImpl(url, {
          headers: { Accept: 'application/vnd.github+json' },
          credentials: 'omit', referrerPolicy: 'no-referrer', signal
        });
      } catch (error) {
        checkAbort(error);
        throw new Error('Cannot reach GitHub. Check your connection and try again.');
      }
      checkAbort();
      if (response.headers?.get('x-ratelimit-remaining') === '0'
        || response.status === 429 || response.status === 403) limited = true;
      if (!response.ok) {
        if (limited) throw new Error(RATE_LIMIT);
        if (response.status === 404) {
          if (target && !number) throw new Error('Issue not found. Check the issue number and public repository name.');
          throw new Error('Repository not found. Check the name and make sure it is public.');
        }
        throw new Error('GitHub returned an error (' + response.status + '). Try again later.');
      }
      let rows;
      try {
        rows = await response.json();
      } catch (error) {
        checkAbort(error);
        throw new Error('Unexpected response from GitHub.');
      }
      checkAbort();
      if (!number) return rows; // A single issue is an object, not a paginated list.
      if (!Array.isArray(rows)) throw new Error('Unexpected response from GitHub.');
      // Never follow an arbitrary Link URL. Rebuild every page on the same API host.
      const link = response.headers?.get('link');
      const more = link ? /rel="next"/.test(link) : rows.length === PAGE_SIZE;
      return { rows, more };
    }

    async function loadIssues() {
      if (target) {
        onProgress('Checking issue #' + target + '…');
        const item = await page('issues/' + target);
        if (item?.pull_request) throw new Error('#' + target + ' is a pull request. Choose an open issue instead.');
        if (item?.state === 'closed') throw new Error('Issue #' + target + ' is closed. Choose an open issue.');
        if (item?.number !== target || item.state !== 'open') throw new Error('Unexpected issue response from GitHub.');
        return [item];
      }
      onProgress('Finding recent open issues…');
      const recent = [];
      // GitHub returns pull requests mixed into the issues endpoint.
      for (let n = 1; n <= 3; n++) {
        let data;
        try {
          data = await page('issues', n, '&state=open&sort=created&direction=desc');
        } catch (error) {
          checkAbort(error);
          if (!recent.length) throw error;
          warnings.push('Only some recent issues could be loaded.');
          break;
        }
        for (const item of data.rows) {
          if (item.pull_request || item.state !== 'open' || recent.some(i => i.number === item.number)) continue;
          recent.push(item);
          if (recent.length === ISSUE_LIMIT) return recent;
        }
        if (!data.more) break;
        if (n === 3) warnings.push('Issue search stopped after 300 mixed GitHub results.');
      }
      return recent;
    }

    const issues = (await loadIssues()).map(item => ({
      ...item, discussion: [], discussionComplete: item.comments === 0
    }));

    onProgress('Checking open pull requests…');
    const pulls = [];
    let complete = false;
    try {
      for (let n = 1; n <= 2; n++) {
        const data = await page('pulls', n, '&state=open&sort=updated&direction=desc');
        for (const pr of data.rows) {
          if (pr.state === 'open' && !pulls.some(p => p.number === pr.number)) pulls.push(pr);
        }
        if (!data.more) {
          complete = true;
          break;
        }
      }
      if (!complete) warnings.push('Only the 200 most recently updated open PRs were checked.');
    } catch (error) {
      checkAbort(error);
      warnings.push('The open PR check could not finish.');
    }

    const pending = issues.filter(i => !i.discussionComplete && !i.assignee && !i.assignees?.length);
    const count = pending.length;
    let finished = 0;
    async function worker() {
      while (pending.length && !limited) {
        const issue = pending.shift();
        const path = 'issues/' + issue.number + '/comments';
        // Comments are oldest first. Keep the newest 100, including a partial last page.
        const last = Math.ceil(issue.comments / PAGE_SIZE) || 1;
        try {
          const data = await page(path, last);
          issue.discussion = data.rows;
          if (last > 1 && data.rows.length < PAGE_SIZE) {
            const previous = await page(path, last - 1);
            issue.discussion = previous.rows.concat(data.rows).slice(-PAGE_SIZE);
          }
          issue.discussionComplete = last === 1 && !data.more && data.rows.length >= issue.comments;
        } catch (error) {
          checkAbort(error);
          // An unread conversation is unknown, even when no comments were returned.
          issue.discussionComplete = false;
        }
        onProgress('Checking discussions (' + (++finished) + '/' + count + ')…');
      }
    }
    await Promise.all(Array.from({ length: Math.min(3, count) }, worker));
    checkAbort();
    const skipped = issues.filter(i => !i.discussionComplete && !i.assignee && !i.assignees?.length);
    if (skipped.length) warnings.push('Some discussions are incomplete. Check GitHub before claiming an issue.');
    if (limited && warnings.length) warnings.push(RATE_LIMIT);
    return { repo, target, issues, pulls, complete, warnings };
  }

  const api = { parseRepo, scan };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else globalThis.ScoutGitHub = api;
})();

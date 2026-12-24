// Shared between the browser and the offline tests. No network calls here.
(function () {
  'use strict';

  // Ignore sample inputs, quotes, and the hidden instructions in PR templates.
  function prose(markdown = '') {
    let fence = '';
    return String(markdown || '')
      .replace(/<!--[\s\S]*?(?:-->|$)/g, ' ')
      .split(/\r?\n/)
      .filter(line => {
        const marker = line.match(/^ {0,3}(\x60{3,}|~{3,})/)?.[1];
        if (fence) {
          if (marker?.startsWith(fence)) fence = '';
          return false;
        }
        if (marker) fence = marker;
        return !marker && !/^(?: {4}|\t|\s*>)/.test(line);
      })
      .join('\n')
      .replace(/\x60+[^\x60\n]*\x60+/g, ' ')
      // Prefer the destination over a potentially misleading display label.
      .replace(/\[[^\]\n]{1,300}\]\((https?:\/\/[^\s)]+)\)/gi, '$1');
  }

  // Match the whole reference so "other/project#17" can never fall back to "#17".
  const reference = /(?<![\w./#-])(?:(?:https?:\/\/(?:www\.)?github\.com\/([\w.-]+\/[\w.-]+)\/issues\/)|(?:([\w.-]+\/[\w.-]+))?#)([1-9]\d*)(?![\w-])/gi;
  const closing = /\b(?:close[sd]?|fix(?:es|ed)?|resolve[sd]?)\b[\s*:]*$/i;
  const negated = /(?:\bnot|n't|never)\s*$/i;

  function indexPulls(repo, pulls) {
    const byIssue = new Map();
    for (const pr of pulls) {
      if (pr.state && pr.state !== 'open') continue;
      const text = [prose(pr.title), prose(pr.body)].join('\n\n---\n');
      for (const match of text.matchAll(reference)) {
        const target = match[1] || match[2];
        if (target && target.toLowerCase() !== repo.toLowerCase()) continue;
        const number = Number(match[3]);
        if (!byIssue.has(number)) byIssue.set(number, new Map());
        const matches = byIssue.get(number);
        const before = text.slice(Math.max(0, match.index - 50), match.index);
        const keyword = closing.exec(before);
        const closes = Boolean(keyword && !negated.test(before.slice(0, keyword.index)));
        // A closing reference anywhere wins over a casual mention in the same PR.
        if (matches.has(pr.number) && !closes) continue;
        matches.set(pr.number, {number: pr.number, title: pr.title, closes});
      }
    }
    return byIssue;
  }

  // These are review hints, not evidence of a formal assignment.
  const requests = [
    /^\/(?:assign|claim)\b/i,
    /\bassign (?:this(?: issue)? |it )?(?:to )?me\b/i,
    /\b(?:can|could|may) i (?:work on|tackle|take|pick up|claim|try|fix)\b/i,
    /\bi(?:'d like to| would like to| want to|'ll| will) (?:work on|take|pick|claim|tackle|fix|handle|implement)\b/i,
    /\bi(?:'m| am) (?:currently |interested in )?(?:working on|fixing|implementing|claiming|taking)\b/i,
    /^(?:working on|claiming) this\b/i,
    /\bi(?:'ve| have)? (?:already )?(?:opened|submitted|raised) (?:a )?(?:pr|pull request)\b/i
  ];

  function findClaim(repo, issue) {
    for (const comment of [...(issue.discussion || [])].reverse()) {
      if (comment.user?.type === 'Bot') continue;
      const body = prose(comment.body).replace(/’/g, "'").replace(/\s+/g, ' ').trim();
      const hit = requests.map(pattern => pattern.exec(body)).find(match =>
        match && !negated.test(body.slice(0, match.index))
      );
      if (!hit) continue;
      const start = Math.max(0, hit.index - 45);
      const excerpt = (start ? '…' : '') + body.slice(start, start + 155) +
        (body.length > start + 155 ? '…' : '');
      const issueURL = 'https://github.com/' + repo + '/issues/' + issue.number;
      const id = comment.id || comment.html_url?.match(/#issuecomment-(\d+)$/)?.[1];
      return {
        author: comment.user?.login || 'Contributor',
        excerpt,
        url: /^\d+$/.test(id) ? issueURL + '#issuecomment-' + id : issueURL
      };
    }
    return null;
  }

  const easy = /\b(?:good first (?:issue|bug|task)|beginner(?: friendly)?|first timers? only|easy|base camp|newcomer)\b/i;

  function analyze({ repo, issues, pulls = [], complete }) {
    const index = indexPulls(repo, pulls);
    return issues.map(issue => {
      const labels = (issue.labels || []).map(l => typeof l === 'string' ? l : l.name);
      const beginner = labels.some(l => easy.test(l.replace(/[-_]+/g, ' ')));
      const assignees = (issue.assignees || []).map(a => a.login);
      if (!assignees.length && issue.assignee?.login) assignees.push(issue.assignee.login);
      const matches = [...(index.get(issue.number)?.values() || [])];
      const prs = matches.map(({number, title}) => ({number, title}));
      const claim = findClaim(repo, issue);
      let status, reason;
      if (assignees.length) {
        status = 'taken';
        reason = 'This issue already has an assignee.';
      } else if (matches.some(m => m.closes)) {
        status = 'taken';
        reason = 'An open pull request proposes to close this issue.';
      } else if (prs.length) {
        status = 'review';
        reason = 'An open pull request mentions this issue.';
      } else if (claim) {
        status = 'review';
        reason = 'Someone may have claimed this in the discussion.';
      } else if (!complete || !(issue.discussionComplete ?? (issue.comments === 0))) {
        status = 'unknown';
        reason = !complete ? 'The open pull request check was incomplete.' : 'Some comments could not be checked.';
      } else {
        status = 'clear';
        reason = 'No competing work found in the records checked.';
      }
      return {number: issue.number, title: issue.title, labels, status, reason, assignees, prs, claim, beginner};
    });
  }

  const Scout = { analyze };
  if (typeof module !== 'undefined' && module.exports) module.exports = Scout;
  else globalThis.Scout = Scout;
})();

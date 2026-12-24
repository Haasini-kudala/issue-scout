# Issue Scout

**Which GitHub issues are worth asking about?** Paste a public repository or an open issue URL. Issue Scout checks assignments, open pull requests and discussion before you spend time on a fix.

[Open Issue Scout](https://haasini-kudala.github.io/issue-scout/) · [Explore the original example](https://github.com/vacanza/holidays/issues/4771)

## Why I built it

While choosing a project for Social Winter of Code Season 7, I came across an unassigned issue about invalid date slices in a Python calendar library. Two people had already opened pull requests. Looking at assignees alone would have sent me down the wrong path.

I built Issue Scout with Codex to do the cross-check in one place. The first version looked only at recent issues. When that same issue dropped off the list, I added a direct issue check so a link from Discord works too.

## Try it in a minute

1. Open the app. Six examples from a public scan of `vacanza/holidays` are available offline. These are historical results from 24 December 2026.
2. Select **Check first** and inspect [#4832](https://github.com/vacanza/holidays/issues/4832). You can follow the comment link to check the context.
3. Paste `https://github.com/vacanza/holidays/issues/4771` and click **Scan**. In the December 24 check, the issue had an assignee and [PR #4772](https://github.com/vacanza/holidays/pull/4772). Live results can change. A closed issue produces a notice.
4. Enter a public `owner/repo` to scan recent issues. Filter by label, title or number. Save promising issues and use **Recheck** before volunteering. Edit or copy a message for the maintainer if useful. The app never sends it.

| Result | Evidence | Suggested action |
| --- | --- | --- |
| Worth asking | No overlap detected in the records checked | Read the contribution guide and ask first |
| Check first | A PR mentions the issue or a comment looks like a claim | Read the linked conversation |
| In progress | Assigned or referenced with closing language by an open PR | Look for another issue or coordinate with the author |
| Incomplete | A required check was incomplete and there was no positive signal | Check GitHub manually |

## Local setup

No installation, account, token or build step is required. Open `index.html` directly, or serve this directory locally:

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

Visit [localhost:8000](http://127.0.0.1:8000/). Live scans require internet access. Bookmarks are snapshots saved in browser storage. Use a local server if your browser restricts storage or clipboard access on local files.

## How it works

- [github.js](github.js) makes read-only requests to GitHub's public REST API from your browser. A repository scan keeps up to 12 recent open issues from at most 300 mixed issue and PR records. A direct URL selects that issue instead.
- [scout.js](scout.js) indexes references in the titles and descriptions of up to 200 recently updated open PRs. It distinguishes closing language from ordinary mentions and ignores other repositories, code blocks and quoted text. It looks for English expressions of intent in up to 100 recent comments per unassigned issue. An assignment is already sufficient evidence, so those discussions are skipped.
- [app.js](app.js) renders links to the evidence and lets you filter, bookmark and draft a question. [sample.js](sample.js) contains selected public metadata, shortened references and an excerpt for offline use. It runs through the same analysis as live results.

The tool can miss work discussed elsewhere, manually linked PRs without textual references, informal claims and recently changed activity. It may flag outdated intentions. A result is a starting point for a conversation. GitHub may rate-limit unauthenticated requests. A partial scan flags missing checks and a failed scan preserves the previous results with an error.

## Tests

Use Node.js 20 or newer. No dependency installation is needed.

```sh
node --test
```

The tests use fixtures, including a reconstruction of the earlier two-PR situation for issue #4771. They cover reference matching, duplicate PRs, claim detection, URL validation, pagination, rate limits, aborted scans and incomplete results. The offline sample includes only the relevant excerpts from the later scan.

Built by [Haasini Kudala](https://github.com/Haasini-kudala) for the SWoC contributor onboarding challenge.

---
name: worker-security-review
description: Security checklist for this app's Cloudflare Worker, D1 database and browser pages - secrets, parameterised D1 queries, role checks on the server, HTML escaping, uploads, AI/OCR cost abuse, rate limits, CORS, and what leaks in errors or logs. Use when adding or changing a Worker route, a D1 query, sign-in or admin rules, file uploads, anything that renders user or venue text as HTML, or an AI call, and before making a tool available to more people.
---

# Worker + page security review

Distilled from ECC `security-review` (with `production-audit` lenses), cut down to this stack: `worker/relay-worker.js` + D1 + KV/R2, static pages built by `scripts/build_apps.py`, the VM server kit behind a Cloudflare Tunnel.

Go through only the sections the change touches. For each finding give file:line, what an attacker or careless user could do, and the fix.

## 1. Secrets
- No keys or tokens in any `.html`, `.js` served to the browser, `wrangler.toml` `[vars]`, or git history. Use `wrangler secret` (Worker) and `SERVER_*` env vars (VM).
- AI provider keys are used **only** inside the Worker or the server, never sent to the page.
- `grep -nE "sk-|AIza|api[_-]?key|secret|token" -- *.html *.js` on the diff.

## 2. D1 queries
- Always `prepare("… WHERE id = ?").bind(id)`. Never build SQL with template strings or `+`, including `ORDER BY` / column names. For those, pick from a fixed allow-list.
- Multi-row changes that must happen together go in `batch()`.
- Deletes: check ownership in the same `WHERE` (`AND owner = ?`).

## 3. Who is allowed (server-side)
- Every route gets the session user in the Worker and checks role and tool access **there**. Hiding a button is not access control.
- Blocked users and revoked sessions fail on the next request, not at next sign-in.
- Owner-only data (bug report inbox, admin activity, planner plans, knowledge access) is filtered in the query, not in the page.

## 4. Rendering text as HTML
- Anything from users, venue menus, scraped sites, OCR, AI output or imported files goes through the page's `esc()` before `innerHTML`, or set via `textContent`.
- Check attribute contexts too. Several `esc` copies skip `'`, so don't put values inside single-quoted attributes or inline `onclick='…'`.
- No `eval`/`new Function` on imported content. Links from data: allow only `http(s):`.

## 5. Uploads and imported files
- Check size and type in the Worker (not just the `accept=` attribute). Cap pages/images for OCR.
- Store under generated keys, never under the user's file name. Serve with the right `Content-Type` and `Content-Disposition: attachment` for non-images.

## 6. Cost abuse (AI, OCR, Firecrawl)
- Per-user per-minute/day caps and a site-wide spend cap with an off switch (see `ai-fallback-chain`). Every new AI task name must be covered by them.
- Cache by request hash so repeats are free. Reject oversize prompts before calling the model.

## 7. CORS, links and tokens
- `Access-Control-Allow-Origin` is the site's own origin, not `*`, for any route that uses cookies.
- Shareable links (intake link, venue links, portal sign-offs) use long random tokens, expire or can be revoked, and only expose that one venue's data.

## 8. Errors and logs
- Error responses say what to do, not stack traces or SQL. Logs and bug reports don't store full session cookies, keys, or card/bank data.
- Bug report emails: reply-to is the reporter, and content is escaped.

## 9. Server kit / tunnel
- Caddy checks the shared key on every route. No ports open to the internet. Containers don't run as root where avoidable.

## Output

```
SEC-001 [HIGH] worker/relay-worker.js:LINE  D1 ORDER BY built from ?sort=
  risk: SQL injection, read other orgs' rows
  fix:  map sort to an allow-list
```

End with what was **not** reviewed. If there are policy or legal gaps, point to the `legal-pages` skill.

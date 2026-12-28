---
name: error-handling
description: How failures should behave in this app - Worker routes returning { error, code } with the right status, timeouts on every outside call (VM server, OCR, Claude, Gemini, Firecrawl), retrying only failures that might succeed next time, falling back instead of failing, and pages showing a plain next step while clearing stale data. Use when adding or changing a Worker route or an outside call, a fetch in a page, an import/upload, or when a user reports a vague error, a spinner that never stops, or old data shown after a failure.
---

# Error handling

Distilled from ECC `error-handling`, fitted to `worker/relay-worker.js` and the plain-JS pages.

## Rules

1. **Never swallow.** Every `catch` either handles the error (with a fallback or a message), passes it up, or logs it. The one accepted empty catch is the `ALTER TABLE … .catch(() => {})` pattern (see `database-migrations`).
2. **Users and logs get different text.** The user sees what happened and what to do next. Details (status, provider message, stack) go to the console or log, never into the page.
3. **Every outside call has a timeout.** In the Worker, `signal: AbortSignal.timeout(…)` like the existing server/OCR/Gemini calls. In pages, `AbortController` with a timeout. A spinner that can spin forever is a bug.

## Worker side

- Reply through the existing `api({ error, code }, status)` shape. Keep `code` machine-readable and stable, since pages branch on it. Reuse the codes `worker/relay-worker.js` already has before inventing one: `invalid_argument`, `not_granted` / `not_granted_edit`, `rate_limited`, `unavailable`, `server_not_connected`, `tool_error`, `refused`, `image_rejected`, `sampling_disabled`, `expired`. A new code needs a matching message in the page helper.
- Status: 400 bad input, 401 not signed in, 403 not allowed, 404 missing, 413 too big, 429 limit hit, 502 an outside service failed, 503 switched off or not configured. Don't return 200 with an error inside.
- Copy the existing style of message: "Claude is busy right now. Try again in a minute."
- Outside services:
  - **Retry once** only for network errors, timeouts, 429, 500/502/503/504/529. Respect `Retry-After` and keep the total within the Worker time limit.
  - **Never retry** 400/401/403/404/413, a bad key or a validation error. It will fail the same way and may cost money.
  - **Fall back instead**: VM server/OCR down → the next step in the chain (see `ai-fallback-chain`, `rules-first-parsing`). Say in the response which route answered, so the page can mention a reduced result.
- If a spend reservation was made before an AI call, correct or release it in `finally` (as `claude_calls` does: worst case first, corrected after).
- Write unexpected failures to `activity` or the call log with enough detail to fix (route, code, provider status). Leave out user content and secrets.

## Page side

- Wrap fetches in one helper per page that: sets the timeout, parses `{ error, code }`, turns `code` into a friendly sentence, and throws a small `{ code, message }` object.
- **On failure, clear or mark what's stale**: if loading venue B fails, don't leave venue A's rows under B's name (see `button-flow-audit`, pattern 7).
- **Roll back optimistic UI**: if a row was removed or ticked before the server confirmed, put it back and say so.
- Keep the user's work. A failed save must not wipe the form. Keep a local copy (session restore) until the server confirms.
- Specific beats general: "That file is over 20 MB. Try a PDF of just the menu pages" beats "Upload failed". For limits, say when it resets. For `not_granted`, say who can grant access (the owner, on /admin). For `server_not_connected`, offer the non-server route.
- Offer the next action as a button where possible: Try again, Use the free reader instead, Report this (bug report form, pre-filled with the code).
- Imports (CSV/xlsx/PDF/.drawio/guide HTML): check the format first and list what's wrong by row or sheet. Never half-import silently.

## Review checklist

- [ ] every `fetch` (Worker and page) has a timeout
- [ ] retries only on transient codes, at most once or twice, bounded time
- [ ] error responses use `{ error, code }` + a real status
- [ ] no raw provider text, stack or SQL reaches the page
- [ ] stale data cleared / optimistic changes rolled back on failure
- [ ] the user's input survives a failed save
- [ ] the message says what to do next

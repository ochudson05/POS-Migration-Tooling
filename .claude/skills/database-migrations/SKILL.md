---
name: database-migrations
description: Change the D1 database safely in this repo, where tables are created in code by worker/relay-worker.js (tables() and the per-feature CREATE TABLE IF NOT EXISTS batches) and columns are added with ALTER TABLE ... catch. Covers adding columns and tables, renaming or reshaping in two steps without breaking rows saved earlier, backfilling in batches, indexes, keeping old browser data (localStorage, venue records, session restore) readable, and how to back out. Use before adding, renaming or removing a D1 column or table, changing what a JSON-in-a-column field holds, or changing the shape of anything saved in the browser.
---

# Database migrations (D1 + saved browser data)

Distilled from ECC `database-migrations`, fitted to how this repo works. There is no migrations folder and no `wrangler d1 migrations`. Schema lives in `worker/relay-worker.js`:

- `tables(env)` near the top (login_codes, sessions, users, activity, settings, claude_calls, claude_cache) runs once per isolate (`TABLES` flag).
- Feature blocks further down create their own tables (intake*, guides/guide_imgs, reports, planner_plans, kg_notes).
- New columns: `await env.DB.prepare('ALTER TABLE x ADD COLUMN y …').run().catch(() => {})`, with a comment saying why and what the default means.

Keep using that pattern. It means a deploy updates the schema by itself on the next request, with no manual step.

## Safe changes (one deploy)

- **New table**: `CREATE TABLE IF NOT EXISTS` in the relevant block, plus `CREATE INDEX IF NOT EXISTS` for every column you filter or sort by (`at`, `email`, `venue`, `token`).
- **New column**: `ALTER TABLE … ADD COLUMN` with `.catch(() => {})`. It must be nullable or have a `DEFAULT`. SQLite can't add `NOT NULL` without a default. Choose the default that is **safe for existing rows**. Access flags default to off (like `claude`, `knowledge` = 0), unless the user says otherwise.
- Every reader treats the new column as possibly `NULL` on old rows.
- Put the `ALTER` **after** the `CREATE` of that table, and in the same function that runs before any query on it.

## Risky changes (two steps)

SQLite/D1 can't rename or retype columns safely in place, and old code may still be running during a deploy. So:

1. **Add**: create the new column or table. Write to **both** old and new. Read new, falling back to old (`row.new ?? row.old`).
2. **Backfill**: copy old → new in batches (see below). Check the counts match.
3. **Switch**: a later deploy reads only new and stops writing old.
4. **Clean up** (optional, much later): stop referring to the old column. Leave it in place. Dropping a column in D1 means rebuilding the table, which isn't worth the risk.

Never drop a table or delete rows as part of a migration without the user's explicit yes. Export first (`wrangler d1 export` or the D1 MCP query tool).

## Backfills

- Run them from an owner-only route or a one-off Worker call, **not** inside `tables()` (it runs on every cold start).
- In batches: `UPDATE … WHERE id IN (SELECT id FROM t WHERE new IS NULL LIMIT 500)`, repeated until `meta.changes` is 0. Keep each call well under the Worker CPU limit.
- It must be safe to re-run (only touch rows where `new IS NULL`).
- Log it to `activity` (`what: 'migrate'`).

## JSON stored in a column (tools, steps, venues, data, items, context)

Treat these like a schema too:
- Add a version field to the object (`v: 2`) when the shape changes, and write a `upgrade(obj)` that turns any older version into the current one at read time.
- Readers ignore unknown keys and default missing ones.
- Don't change what an existing key *means*. Add a new key instead.

## Data saved in the browser

The same rules apply to `localStorage` keys, venue records (`src/shared/venue-record.js`), venue link payloads (`src/shared/venue-link.js`), converter session restore and Guide Recorder `chrome.storage`:
- A renamed key → read the new key, fall back to the old one and copy it across once. Keep the fallback for a while (people return after weeks).
- A changed shape → version + `upgrade()` as above.
- Venue links and intake links sent to other people may be opened months later. Old payloads must still load or fail with a clear message.

## Check before deploy

- Run `tests/_test-syntax.html` (Worker imports) and the other rows in `prove-the-fix`.
- Write down: the old-data case you tested (an existing row or saved key), what happens if the old Worker version is still serving for a minute, and how to back out (usually: redeploy the previous version. Added columns can stay).
- Run `change-impact` first if the column or key is read by more than one page.

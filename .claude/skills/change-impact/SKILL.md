---
name: change-impact
description: Before a change that crosses files, list everything it can break, with evidence from real code references (grep), not guesses. That covers which pages include a shared file, built outputs, storage keys, Worker routes, D1 tables, venue links and hosted vs local copies. After the change, compare the actual diff with that list. Use before renaming or reshaping a shared function, storage key, CSV column, venue record field, Worker endpoint or D1 table, before touching scripts/build_apps.py or src/shared/hosted.js, or when asked "what will this break?".
---

# Change impact

Distilled from ECC `change-impact`, fitted to this repo. Read-only until the list is agreed.

## Before: answer each with evidence

Use `Grep` across `*.html`, `*.js`, `*.py` (and `server/`, `guide-recorder/`, `menu-scraper/` when relevant). Write `unverified` against anything you couldn't prove. Don't infer from file names.

1. **Code**: who calls it? Shared files are inlined into the launcher by `scripts/build_apps.py`: `src/shared/menu-knowledge.js`, `src/shared/venue-link.js`, `src/shared/venue-search.js`, `src/shared/venue-record.js`, `src/shared/kds-router.js`, `src/shared/guide-import.js`, `src/shared/hypercare.js`, `src/shared/team-views.js`, `src/shared/global-search.js`, `src/shared/shell.js`, `src/shared/theme-boot.js`, `src/shared/hosted.js`. A change there affects every tab. `worker/kg-steps.js` is **generated** from `src/tools/setup-tracker.html`.
2. **Built outputs**: `apps.html`, `public/index.html`, `public/admin.html`, `public/planner.html`, `public/intake.html`, `public/knowledge.html`, `public/login.html`, `public/legal/`. Also any claude.ai artifact copies (tool map, menu converter, setup tracker). Do they need rebuilding or republishing?
3. **Stored data**: `localStorage` keys, the session restore format, venue records, venue link payloads, D1 tables, the artifact db. Will data saved yesterday still load? If not, you need a migration or a fallback read of the old shape.
4. **Interfaces**: CSV/xlsx columns (Oolio import, price lists, Setup Tracker hardware CSV), Worker routes and JSON shapes, the server kit's endpoints, the Guide Recorder export format. Who reads them? Oolio's importer, other tabs, the vault sync task.
5. **Access**: does this change who can see or do something (admin roles, tool access, owner-only sections, the planner's two accounts)? Rules must be enforced in the Worker, not only hidden in the UI.
6. **Checks**: which rows of `prove-the-fix` apply?
7. **Release**: order (Worker before page? D1 migration first?), how to roll back, and anything that can't be undone (deleted D1 rows, a sent email, an overwritten artifact version).

For a small change, put the answers in the reply. Only write a file if the user asks.

## After: compare the diff with the plan

- Does the diff touch files that weren't on the list? Either add them with a reason, or back them out.
- Was every caller from step 1 updated, or shown not to need it?
- Were built outputs regenerated and artifacts republished if needed?
- Is any temporary compatibility code (old key fallback) left in? If so, note when it can go.
- Do the related memory notes in the user's memory dir need updating (e.g. new storage key, new tab)?

## Anti-patterns

- "Only the converter uses this" without a grep.
- Renaming a storage key or CSV column with no fallback for existing data.
- Changing a source page and forgetting it's served from the built copy.

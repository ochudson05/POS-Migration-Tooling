# Customer links Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. (Oscar said "run with it": executed natively in one session, no subagents.)

**Goal:** One private link per venue whose contents the team picks from a new Customer links page, with interactive till and online-store previews and a menu editor that sends changes back.

**Architecture:** Extend the existing `intake.portal` JSON with `blocks`, `needs`, `dates`, `contact` and a `preview` pack; add three staff routes (`config`, `preview`, `apply-edits`) and one venue route (`revise` with `what:'menu'`); the public GET removes parts that are not ticked. Previews are generic kit pages (`/kit/pos.html`, `/kit/store.html`) that read the pack from the link. A new staff page `/links` builds the pack and shows the venue's changes.

**Tech Stack:** Cloudflare Worker (`relay-worker.js`) + D1, single-file HTML pages built by `build_apps.py` into `public/`, the browser test harness `_test-portal.html` (worker with sql.js standing in for D1).

**Spec:** `docs/superpowers/specs/2026-12-18-customer-links-design.md`

## Global Constraints
- Portal JSON limit `PORTAL_MAX = 900000` bytes; edit revisions `REV_MAX = 10` and `REV_BYTES = 250000` (existing constants reused).
- Token pattern `TOKEN = /^[A-Za-z0-9_-]{24}$/`; the public routes never trust the browser: rebuild values from known fields with capped lengths.
- Block ids exactly: `welcome, progress, needs, form_biz, form_contact, form_menu, form_look, form_staff, form_more, preview_till, preview_store, editor, layout, kds, signoffs, guides, contact`.
- Old links (no `blocks`) show everything, as today.
- Edits: at most 600 per revision; price numeric 0 to 9999.99; name 100, description 400 characters.
- Do not read `relay-worker.js` from a shell (privacy plugin): use Read, Grep, Edit. The user runs git.
- Styling follows `oolio-ui-match` (dark tokens, `--primary`).

## Review Focus
1. A venue with a hidden block opens the raw API URL: the hidden part must not be in the JSON (test in Task 1).
2. A link made before this change (no `blocks`, no `preview`) still loads and shows everything (Task 1, Task 3).
3. Menu edits with junk (negative price, huge text, unknown product, 2,000 rows): stored cleaned and capped, never a 500 (Task 1).
4. The venue edits, closes the tab, returns: their edits are still there (Task 3).
5. Publishing from the Setup Tracker after configuring blocks must not wipe `blocks`, `preview`, `needs`, `dates` (Task 1).

---

### Task 1: Worker routes and filtering

**Files:**
- Modify: `relay-worker.js` (constants, `intakeTables`, `intakeStaff`, `intakePublic`)
- Test: `_test-portal.html` (new section "customer links")

**Interfaces:**
- Produces (portal JSON, all optional): `blocks: string[]`, `needs: {id,t}[]`, `dates: {install,training,golive}`, `contact: {name,phone,email}`, `preview: {ver,at,brand:{name,address,primary,contrast,logo,banner},menu:{products,groups},layout:{pages},secs:[{name,items}]}`.
- Produces routes: staff `POST intake/config {venue,blocks,needs,dates,contact}`; `POST intake/preview {venue,preview}`; `POST intake/apply-edits {venue,index}`; `status` returns `menuRevisions`. Venue `POST /api/public/intake/<token>/revise {what:'menu',name,note,edits}`; public GET returns `menuRevision`.
- Produces helpers: `BLOCKS` (the id list), `cleanBlocks(a)`, `cleanPreview(p)`, `cleanEdits(a)`, `filterPortal(portal, data)`.

- [ ] **Step 1: Write failing tests** in `_test-portal.html`: `config saves blocks and drops unknown ids`; `hidden parts are not in the public response` (blocks `['welcome']` with plan, kds, preview published: GET has no `plan`, `kds`, `preview`); `old link with no blocks returns everything`; `publish keeps blocks, preview, needs, dates`; `preview cleaning caps the pack and rebuilds fields` (extra keys removed, bad colour becomes default, pack over 900 KB gives 413); `menu revise needs a name`; `menu revise cleans edits` (price -5 dropped, 2,000 edits trimmed to 600, text cut to 400); `menu revise logs a sign-off entry with rev true and shows in inbox`; `apply-edits changes the pack and bumps ver`; `view-only staff cannot config`.
- [ ] **Step 2: Run the harness; expect the new checks to FAIL** (open `/_test-portal.html` on a local static server, read `window.__log`).
- [ ] **Step 3: Implement** the helpers and routes above in `relay-worker.js`; add column `menu_revisions TEXT` in `intakeTables`; raise `PORTAL_MAX` to 900000; in `publish` copy `blocks, needs, dates, contact, preview` from the old portal when absent; in public GET call `filterPortal` (delete `plan`, `kds`, `menu`, `golive`, `preview`, `progress`-related keys not ticked) and `guides: []` when `guides` is not ticked; add `reviseMenu` and call it from `revise` when `b.what === 'menu'`.
- [ ] **Step 4: Run the harness; expect all checks PASS** including the existing ones (nothing else regressed).
- [ ] **Step 5:** Hand the user the commit commands (Task 6).

### Task 2: Kit pages (the previews, reading the pack)

**Files:**
- Create: `kit/pos.html`, `kit/store.html` (from `demo-builder/pos_template.html`, `store_template.html`)
- Modify: `build_apps.py` (write both to `public/kit/`), `relay-worker.js` (`PUBLIC` also allows `/kit/`)
- Test: browser run of each page against a mocked `/api/public/intake/<token>`

**Interfaces:**
- Consumes: public GET response `{portal:{preview}}` and optional `?t=<token>`.
- Produces: each kit page exposes `window.kitReady` (Promise) and listens for `postMessage({type:'mh-edits', edits})` and re-renders; the pack replaces `MENU`, `LAYOUT`/`SECS`, `BRAND` (primary, contrast, logo, banner, name, address).

- [ ] **Step 1: Test:** with a mocked fetch returning the Coolangatta pack, the till shows its 90 tiles and the store shows 71 cards; `postMessage` with `{type:'mh-edits', edits:[{k:'Aussie', price:30}]}` changes the card price; with no `?t=` the page shows a clear "link missing" message.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement** the loader (`async function loadPack()`), apply edits (`applyEdits(menu, edits)`: hide removes from sections/tiles; name, description, price, size prices), keep the Oolio-styled behaviour already in the templates.
- [ ] **Step 4: Run, expect PASS; console clean.**

### Task 3: Venue page blocks, previews and menu editor

**Files:**
- Modify: `intake.html`
- Test: browser run with a mocked API (blocks subset, old link, edits round trip)

**Interfaces:**
- Consumes: Task 1 public GET (`portal.blocks`, `portal.preview`, `menuRevision`) and `revise`.
- Produces: `renderBlocks()` showing only ticked blocks in order; `editorInit()`; draft key `mh.intake.menu.<token>.<preview.ver>` in localStorage.

- [ ] **Step 1: Test:** `blocks=['welcome','editor']` shows only those and no form; no `blocks` shows the form as before; editor edits a price, the store frame receives `mh-edits`; **Send my changes** posts `{what:'menu',name,note,edits}` and needs a name; reload restores edits from `menuRevision` or the draft.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement** block renderers (welcome, progress, needs with ticks saved into the answers as `needsDone`, form sections shown or hidden by block, preview cards opening full-screen frames of `/kit/pos.html?t=` and `/kit/store.html?t=`, contact), and the editor table (category groups, name, description, price per size, hide, reset, changed-cell highlight, live store frame on the side, stacked on narrow screens).
- [ ] **Step 4: Run, expect PASS; console clean; the existing form still saves and uploads.**

### Task 4: Staff page `/links`

**Files:**
- Create: `links.html`
- Modify: `build_apps.py` (write `public/links.html`), `hosted.js` (add the "Customer links" tab), `intake.html`/`relay-worker.js` only if a gap appears
- Test: browser run with a mocked staff API

**Interfaces:**
- Consumes: Task 1 staff routes, `/api/db/list?coll=orgs` (venue list), `/api/intake/status|create|revoke|extend`.
- Produces: `buildPack({importCsv, groupsCsv, layoutJson|null, brand})` returning `{preview, warnings}` (port of `demo-builder/build_menu.py` and `build_layout.py`: sizes from Variant rows, group order, link matching, unmatched list), `diffEdits(pack, revision)` returning rows `{item, field, old, nu, action}`, `changesCsv(rows, note)`.

- [ ] **Step 1: Test:** `buildPack` on a small import gives products, sizes, groups and a warning for an unmatched link; `diffEdits` marks a rename as `new item + archive old`; `changesCsv` quotes commas and quotes.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement** the page: venue picker, link status buttons, presets, ordered checklist (up/down), needs/dates/contact editor, preview-pack panel (two CSV drops, layout file, colour, logo and banner resized with canvas to the size budget), **Save and show** (calls config then preview), "what the venue sees" frame (`/intake/<token>`), and the **Changes from the venue** panel with Download CSV and Apply to preview.
- [ ] **Step 4: Run, expect PASS; console clean.**

### Task 5: Build, docs, skills, memory

**Files:**
- Modify: `build_apps.py` outputs checked; `.claude/skills/customer-demo-builder/SKILL.md`, `.claude/skills/private-preview-link/SKILL.md` (point to the new flow); memory note.

- [ ] **Step 1:** `python build_apps.py` completes and writes `public/links.html`, `public/kit/pos.html`, `public/kit/store.html`, `public/intake.html`.
- [ ] **Step 2:** Update the two skills and `customer-previews` memory to describe Customer links.

### Task 6: Final check and hand-over

- [ ] **Step 1:** Run the full harness (all checks PASS), open `/links`, `/intake/<test token>`, `/kit/*` locally with mocked data, screenshot, console clean.
- [ ] **Step 2:** Give the user the exact commit commands (project and personal skills repos) and the list of what to check on the live site.

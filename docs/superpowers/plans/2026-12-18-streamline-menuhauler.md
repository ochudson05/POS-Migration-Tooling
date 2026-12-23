# Streamline Menu Hauler Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every tool uses the active venue from the Cloudflare D1 venue list, can switch venue in place, and is reachable from every other tool.

**Architecture:** A small `venue-bridge.js` wraps the existing `window.OolioVenues` (Setup Tracker's D1-backed list) into one API every tool calls. A single fixed tool bar and the one `#lx-venue` picker are rendered by the launcher shell and mirrored into frames and standalone pages (/planner, /knowledge, /links). Tools migrate in stages.

**Tech Stack:** plain JS/HTML built by `build_apps.py` into `apps.html` + `public/index.html`; Cloudflare Worker `relay-worker.js` with D1; local checks via `_test-*.html` pages and `regress.py`.

**Spec:** docs/superpowers/specs/2026-12-18-streamline-menuhauler-design.md

## Global Constraints
- Never rename a tool key; a new/changed key must be updated in all 5 places: shell.js TOOLS, hosted.js TOOLKEYS, admin.html TOOLNAME, relay-worker.js TOOLS, build_apps.py.
- Access from /admin stays Worker-enforced; the bar only hides what the user can't open.
- Page Planner stays limited to its two accounts.
- Tool internals are not redesigned; only venue wiring and nav change.
- Exports still go in `exports\<Venue> menu\` (never project root).
- Git commits are run by the user: each task ends with the exact commit commands for them to run, not a commit by me.

## Review Focus
- No venues yet / list still loading: tools show a "Pick a venue" empty state, not an error.
- Switching venue while a tool has unsaved work: the tool asks before discarding.
- Active venue deleted or archived by someone else: the bridge falls back to none and fires change.
- Read-only users (`OolioVenues.readOnly`): `save()` returns false and tools show view-only.
- Frame/standalone page loaded before the launcher: the bridge waits for `ready` instead of throwing.

---

### Task 1: Venue bridge

**Files:** Create `venue-bridge.js`, `_test-bridge.html`; Modify `build_apps.py` (include after venue-link.js).

**Interfaces:**
- Produces `window.mhVenue`: `current(): Venue|null`, `id(): string`, `list(): Venue[]`, `switchTo(id: string): void`, `onChange(fn: (v: Venue|null) => void): () => void` (returns unsubscribe; fires once immediately if ready), `save(patch: object, why?: string): boolean`, `folder(): string` (safe folder name `<Venue> menu`), `readOnly: boolean`.
- Consumes `window.OolioVenues` (`active`, `setActive`, `on`, `save`, `list`, `readOnly`, `ready`).

- [ ] **Step 1:** In `_test-bridge.html` stub OolioVenues and assert: `onChange` fires on `switchTo`; `save` returns false when `readOnly`; `current()` is null when the active id is missing from `list()`; `folder()` strips `\/:*?"<>|`.
- [ ] **Step 2:** Open the page in the browser pane; expect the assertions FAIL (file missing).
- [ ] **Step 3:** Implement `venue-bridge.js`; if `OolioVenues` is absent, poll up to 40×500 ms (same pattern as shell.js `hookV`).
- [ ] **Step 4:** Reload `_test-bridge.html`; expect all PASS. Run `python build_apps.py`; no error.
- [ ] **Step 5:** Give the user the commit commands.

### Task 2: One venue picker and one fixed tool bar

**Files:** Modify `build_apps.py` (nav markup ~lines 324–360 and the dropdown menus), `shell.js` (TOOLS, access filtering, active-tab marking), `venue-link.js` (picker uses `mhVenue`).

**Interfaces:** Consumes `mhVenue` (Task 1) and `window.mhTools`. Produces `window.mhNav.mount(el: HTMLElement): void`, which draws the same bar + picker into any element (used by Tasks 4–5).

- [ ] **Step 1:** Replace the dropdown groups with one flat bar listing every key in `mhTools` (sub-pages Pricing, Menu Update, Photo Editor, Upscale, Routing become bar entries), still hidden per the user's allowed tools.
- [ ] **Step 2:** Make `#lx-venue` sticky in the header on every view, including #map, #legal and Photo Finder.
- [ ] **Step 3:** Browser-verify: from each view click every bar entry; each opens, none missing; picker present everywhere; `read_console_messages` has no errors.
- [ ] **Step 4:** Commit commands.

### Task 3: Venue-blind tools inside the launcher (Restaurant Lookup, Menu Update, Image to Word)

**Files:** Modify `restaurant-lookup.html`, `menu-update.html`, `image-to-word.html`.

**Interfaces:** Consumes `mhVenue.onChange/current/save/folder`.

- [ ] **Step 1:** Restaurant Lookup: on venue change prefill name/location; "Save to venue" calls `OolioVenues.attachLookup(id, P)` (exists). Check: switching prefills; saving shows in Setup Tracker.
- [ ] **Step 2:** Menu Update: load the active venue's saved menu data if stored; name outputs with `folder()`.
- [ ] **Step 3:** Image to Word: show the active venue in the header; name downloads with it.
- [ ] **Step 4:** Browser-verify each across two venues, including the unsaved-work prompt. Commit commands.

### Task 4: Photo tools (Photo Finder frame, Editor, Upscale/GIF)

**Files:** Modify `shell.js` (`syncFrame` also posts the venue), `photo-finder.html`, `photo-editor.html`, `photo-upscale.html`.

**Interfaces:** Frame message `{mh:'venue', id:string, name:string, folder:string}` sent on load and on every change.

- [ ] **Step 1:** Photo Finder listens for the message; saved photos go to the venue folder. Check: switching venue changes the folder name.
- [ ] **Step 2:** Editor and Upscale/GIF use `folder()` for output names and show the venue name.
- [ ] **Step 3:** Browser-verify all three. Commit commands.

### Task 5: Standalone pages (/planner, /knowledge, /links)

**Files:** Modify `page-planner.html`, `knowledge.html`, `links.html`, `relay-worker.js` (add `GET /api/venues -> [{id,name}]` only if no existing route returns it; reuse the D1 venue docs).

- [ ] **Step 1:** Worker check: signed-in request returns the list; unsigned gets 401; Planner still refuses non-allowed accounts.
- [ ] **Step 2:** Mount the bar + picker on each page via `mhNav.mount`; store the choice under the same localStorage key as the launcher (`ov-active`) so it carries across pages.
- [ ] **Step 3:** Each page opens the chosen venue's data (Links: its link; Planner: its plans; Knowledge: its notes). Browser-verify. Commit commands.

### Task 6: Clean-up and release

**Files:** Modify `tool-map.html`, `SYSTEM-GUIDE.md`; run `regress.py`.

- [ ] **Step 1:** Remove duplicate per-tool venue boxes found in Tasks 3–5.
- [ ] **Step 2:** Run `python build_apps.py`, `regress.py` and every `_test-*.html`; expect no failures.
- [ ] **Step 3:** Update tool map "What's new" and the system guide; deploy with the deploy-and-verify skill and confirm the live version. Final commit commands, one per repo.

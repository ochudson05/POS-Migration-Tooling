# Customer links: choose what each venue sees, with previews and a menu editor

Approved by Oscar on 2026-12-18 ("go with option 1, run with it").

## Intent and why
Each venue already gets one private link (`/intake/<token>`, 30 days) with an intake form, setup progress, a menu to approve, a POS page-layout editor, KDS routing and sign-offs. Today the team presses one "Publish to portal" button that sends everything, the till and online-store previews are hand-built separate pages (`/preview/<folder>/`), and the menu can only be approved or queried with a note.
Goal: one link per venue, tailored to where the venue is in setup (pre-work, training, go-live), built by the team from a single screen, with interactive previews and a menu editor inside the link. The team stops hand-building things per venue.

## Goals
1. A staff page, **Customer links** (`/links`), to pick a venue and tick which blocks its link shows, in what order, with presets (Pre-work, Training, Go-live, Everything), and a live "as the venue sees it" frame.
2. **Interactive previews inside the link**: the till (laid out like the venue's real till) and the online store, built from a saved "preview pack" and styled like the real Oolio screens (skill `oolio-ui-match`).
3. A **menu editor** for the venue: change names, descriptions and prices (every size), hide items; watch the online store preview update; send the changes with their name and a note.
4. The team sees the venue's changes as a before/after table (renames flagged), gets the bell notification, can download a changes CSV, and can apply them to the preview.
5. Other helpful blocks: welcome and dates, progress, "what we need from you" (team-written checklist the venue ticks), contacts and help line, intake form sections (each can be switched off), guides, sign-offs.

## Non-goals
Real ordering or payments; editing option groups, adding items or categories (the editor sends hide/rename/price/description only; a new item is a note); changing Oolio itself (the team applies changes with the menu-update tool); venue logins (the link stays the key); a new database (reuse the existing `intake` row).

## Anti-goals (would be a failure even if it works)
Showing a venue anything the team did not tick (hidden parts must not be sent to the browser); a venue's edits silently overwriting the published menu; losing a venue's edits when they come back; breaking the existing portal (sign-offs, layout and KDS editors, intake form).

## Constraints
- Cloudflare Worker + D1, free plan, no file storage: the preview pack lives in the existing `portal` JSON (limit raised to 900 KB); logo and banner are resized in the browser and stored as small data URIs inside the pack.
- Public side has no sign-in: every public route validates the 24-character token, rate-limits the same way as existing routes, and rebuilds stored values from known fields with lengths capped (like `cleanLayout`).
- The saved menu versions hold only `[name, category, size, price]`; descriptions, option groups and the till layout come from the pack, which the team builds from the venue's Oolio import CSV + modifier-groups CSV and a till layout (Page Planner plan or a layout JSON).
- Existing sign-off history, revisions and the inbox bell must keep working. The shell scripts cannot read `relay-worker.js` (privacy plugin); use Read/Grep/Edit.
- Pages are single-file HTML built by `build_apps.py` into `public/`; the user runs git.

## Approaches considered
A. **Blocks on the existing link (chosen).** Add a `blocks` setting and a `preview` pack to the portal JSON, new staff routes `config` and `preview`, a venue route to send menu edits, and a staff page. Reuses sign-offs, revisions, the bell and the intake form. Least new surface; stays one link.
B. A separate "links" table and a new public page per venue. Cleaner data but duplicates sign-offs, revisions and the inbox; two links to manage.
C. Keep static `/preview/<folder>` pages and only add the menu. Fastest, but still hand-built per venue and not selectable.

## Design

### Blocks (ids, who sees them)
`welcome` (venue name, go-live/training/install dates, who to contact), `progress`, `needs` (team-written list the venue ticks), `form_biz`, `form_contact`, `form_menu`, `form_look` (logo, photos, brand colours), `form_staff`, `form_more`, `preview_till`, `preview_store`, `editor`, `layout` (existing page-layout editor), `kds`, `signoffs`, `guides`, `contact` (help line, email). `blocks` = ordered array of ids. No `blocks` = today's behaviour (everything), so old links keep working.
Presets: **Pre-work** = welcome, needs, all form blocks, progress, contact. **Training** = welcome, progress, preview_till, preview_store, editor, layout, kds, signoffs, guides, contact. **Go-live** = welcome, progress, preview_*, signoffs, guides, contact.

### Data (inside `intake.portal`, all optional)
- `blocks`: ordered ids. `needs`: `[{id, t}]` (venue's ticks go in `data.needsDone`, saved with the form). `dates`: `{install, training, golive}` strings; `contact`: `{name, phone, email}`.
- `preview`: `{ver, at, brand:{name, address, primary, contrast, logo, banner}, menu:{products, groups}, layout:{pages}, secs:[{name, items}]}` (same shapes as `demo-builder/`). `edits` are not stored here.
- New column `menu_revisions` on `intake`: newest 10 of `{name, note, at, ver, edits:[{k, name, desc, price, sizes:{label:price}, hide}]}`; `k` = product name in the pack at that version. Cap 250 KB like layouts.

### Staff routes (signed in, can edit; all merge into the portal like `plan` and `kds`)
- `POST /api/intake/config` `{venue, blocks, needs, dates, contact}` → saves, no republish needed.
- `POST /api/intake/preview` `{venue, preview}` → cleaned and stored; `ver` goes up when content changes.
- `POST /api/intake/apply-edits` `{venue, index}` → merges one revision into the pack (hide/rename/price/description), bumps `ver`, records it.
- `status` already returns the portal; it also returns `menuRevisions`. `publish` keeps `blocks`, `needs`, `dates`, `contact`, `preview`.

### Venue routes (public, token)
- `GET /api/public/intake/<token>`: **filters the portal to the ticked blocks** (anything not ticked is deleted from the response, including `plan`, `kds`, `preview`, guides) and returns `menuRevision` (their newest edit) so work is still there.
- `POST .../revise` with `what:'menu'` → `reviseMenu`: name required, edits rebuilt field by field (lengths capped, prices numeric 0 to 9999.99, at most 600 edits), stored as a revision, logged in `approvals` as "asked for changes" on `menu` with `rev:true`, so the bell and tracker already show it.

### Venue page (`intake.html`)
Renders blocks in the chosen order. The two preview blocks open full-screen frames of `/kit/pos.html?t=<token>` and `/kit/store.html?t=<token>`: generic copies of the demo templates that read the pack from the public GET (and the venue's draft edits from `postMessage` for the live editor preview). The editor is a grouped table (category, item, description, price per size, hide), changed cells highlighted, "Reset item", a live store preview beside it (stacked on a phone), name + note + **Send my changes**; edits autosave on the device and reload from the last sent revision. The form section blocks show/hide the existing sections; `needs` ticks save with the answers; `dates` and `contact` show as plain cards.

### Staff page (`/links`, public/links.html)
Venue picker (same list as the Page Planner), link status (make, turn off, extend, copy), preset buttons and a checklist with up/down arrows, the team-written needs list, dates and contact, a **Preview pack** panel (drop the import CSV, the modifier-groups CSV, a layout file or "use the Page Planner plan"; pick the accent colour, upload logo and banner; shows counts and unmatched items), **Save and show**, a "what the venue sees" frame, and a **Changes from the venue** panel (before/after table, renames flagged as "new item + archive the old one" per the menu-update rules, Download CSV, Apply to preview). A "Customer links" tab is added to the launcher by `hosted.js`.

### Previews
`kit/pos.html` and `kit/store.html` are the current templates with the inline data replaced by a loader (`PACK`), plus `postMessage` hooks. The old `/preview/<folder>` pages stay for Coolangatta.

### Tests
The existing worker-in-browser harness (`_test-portal.html`, sql.js stand-in for D1) gets new checks: config filtering (hidden parts never returned), old links unchanged, preview clean-up and size cap, menu revision rules (name required, bad prices dropped, caps, history entry), apply-edits, publish keeps the new parts. Browser runs of `/links` and the venue page with mocked calls, then a full pass on a local server. `python build_apps.py` must rebuild without errors.

## Decided by the builder (Oscar can change)
- Pack limit 900 KB; logo/banner resized to at most 160 KB combined before sending.
- Hidden blocks are removed on the server, not just hidden on the page.
- `/links` is open to every signed-in person; creating links and saving need edit access (existing rule).
- Old links with no `blocks` show everything.
- A venue rename in the editor is shown to the team as "new item + archive" in the CSV; the pack is only renamed if the team applies it.

## Left to the builder
Exact markup and styling (reuse the existing intake and Oolio tokens), copy text, how the intake page splits into block renderers, the order of the migration steps.

# Where to find everything

Folder layout since 2026-12-28. Older notes, commits and the dated files in `docs/superpowers/` use the old
names, where nearly everything sat in the top folder. Use the table at the bottom to translate them.

## I want to change…

| What | Edit | Then |
|---|---|---|
| Menu Converter | `src/tools/menu-converter.html` | build, `python training/regress.py` |
| Its learned category/printer rules | `training/build_knowledge.py` (writes `src/shared/menu-knowledge.js`) | build, regress |
| Setup Tracker | `src/tools/setup-tracker.html` | build (also regenerates `worker/kg-steps.js`) |
| Another tool | `src/tools/<name>.html` | build |
| Admin, intake form, legal, customer links, knowledge page | `src/pages/<name>.html` | build |
| Business name and contact details on legal pages | `BUSINESS` in `scripts/build_apps.py` | build |
| Light/dark, settings, icons, look | `src/shared/` (`shell.*`, `theme-boot.js`, `*.css`); icons via `scripts/make_icons.py` | build |
| Sign-in, API, permissions, anything server-side | `worker/relay-worker.js` | bump `VERSION`, push |
| Guide Recorder extension | `guide-recorder/` | reload it in Chrome |
| Till / online store previews | `kit/`, `demo-builder/` | build |

**Build** means `python scripts/build_apps.py`, run from the top folder.

## The folders

```
src/
  tools/     menu-converter, menu-update, setup-tracker, training-session, restaurant-lookup,
             photo-finder, photo-editor, photo-upscale, image-to-word, page-planner, tool-map
  pages/     admin, intake, legal, links, knowledge
  shared/    hosted.js (website adapter), venue-link.js, venue-record.js, venue-search.js,
             shell.js/.css, theme-boot.js, festive-lite.js, icons.svg, oolio-theme.css, ops.css,
             menu-knowledge.js, guide-import.js, guides.js, changes.js, pricing.js, kds-router.js,
             hypercare.js, team-views.js, global-search.js
worker/      relay-worker.js (the whole backend), kg-steps.js (generated, don't edit)
scripts/     build_apps.py, make_icons.py, record_till.py (till how-to videos)
docs/        SYSTEM-GUIDE.md, FILE-MAP.md, COMPLIANCE.md, menu-scan-task.md, superpowers/ (dated plans)
tests/       _test-*.html (local only, ignored by git)
public/      the website as deployed: mostly GENERATED (see below)
kit/         till and online-store preview sources
server/      Docker / Cloud Run kit for the optional server
menu-scraper/    Python scraper and OCR service
training/        Menu Reader training and scoring
demo-builder/    builds venue preview packs
guide-recorder/  Chrome extension
site-viewer/     local read-only database viewer
exports/         local only: venue menus, reports and other working files (ignored by git)
.claude/         Claude Code agents, skills and preview servers
```

Top folder: `README.md`, `THIRD_PARTY_NOTICES.md`, `wrangler.toml` (Cloudflare needs it there), and
`apps.html` (generated: the whole launcher, for opening locally).

`call reports/` may also appear in the top folder. It is private, local and ignored by git.

## Generated or hand-made?

- **Generated, never edit:** `apps.html`, `worker/kg-steps.js`, and in `public/`: `index.html`, `login.html`,
  `admin.html`, `intake.html`, `knowledge.html`, `links.html`, `planner.html`, `legal/index.html`, `kit/`,
  `.well-known/security.txt`.
- **Hand-made, lives only in `public/`:** `public/preview/` (old one-off venue previews) and
  `public/legal/guide-recorder-privacy.html`.

## Running the tests

Start the `tools-static` preview server (serves the top folder), then open `tests/_test-<name>.html`.
Each test page has `<base href="../">`, so paths inside it are written from the top folder.
Converter accuracy: `python training/regress.py`.

## Old name → new place

| Old (top folder) | Now |
|---|---|
| `menu-converter`, `menu-update`, `photo-*`, `restaurant-lookup`, `setup-tracker`, `training-session`, `image-to-word`, `page-planner`, `tool-map` (`.html`) | `src/tools/` |
| `admin`, `intake`, `knowledge`, `legal`, `links` (`.html`) | `src/pages/` |
| shared `.js`, `.css`, `icons.svg` | `src/shared/` |
| `relay-worker.js`, `kg-steps.js` | `worker/` |
| `build_apps.py`, `make_icons.py` | `scripts/` |
| `SYSTEM-GUIDE.md`, `COMPLIANCE.md`, `menu-scan-task.md` | `docs/` |
| `_test-*.html` | `tests/` |
| `incident reports/`, `skills-index.html` | `exports/` |

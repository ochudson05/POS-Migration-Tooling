# POS-Migration-Tooling

Menu Hauler: web tools for setting a hospitality venue up on Oolio One. It looks up the venue, reads its menus
from any source (website, PDF, photo, ordering app) and builds the Oolio import spreadsheet. It also finds product
photos, tracks the setup checklist and turns pictures of documents into Word files. The team shares one set of
venue records behind a sign-in.

Start with [docs/SYSTEM-GUIDE.md](docs/SYSTEM-GUIDE.md) for the plain-language map of how it fits together.

## What's here

[docs/FILE-MAP.md](docs/FILE-MAP.md) says where to find everything and what to edit for each kind of change.

| Path | What it is |
|---|---|
| `src/tools/` | The tools (menu converter, menu update, photo finder, setup tracker, tool map and so on) |
| `src/pages/`, `src/shared/` | Admin, intake, legal, links and knowledge pages; the code and styles the tools share |
| `docs/`, `tests/` | Guides; local test pages |
| `worker/relay-worker.js`, `wrangler.toml` | The Cloudflare Worker: serves the site, sign-in, admin and the shared records API |
| `scripts/build_apps.py` | Builds the hosted site into `public/` (generated: rebuild rather than edit by hand) |
| `guide-recorder/` | Chrome extension for recording step-by-step guides |
| `menu-scraper/` | Python service that fetches and reads menus |
| `server/` | Docker Compose, Caddy and backup kit for the optional server |
| `site-viewer/` | Local read-only viewer for the website's data |
| `training/` | Menu-reading knowledge build and regression checks |
| `.claude/` | Claude Code agents and skills for this project |

## Setup

Secrets are set on the Worker, never committed. The header comment of `worker/relay-worker.js` lists each one and the
deploy steps. `server/README.md` covers the server kit. `.env` files are gitignored; copy the `.env.example` files.

See also [docs/COMPLIANCE.md](docs/COMPLIANCE.md) and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

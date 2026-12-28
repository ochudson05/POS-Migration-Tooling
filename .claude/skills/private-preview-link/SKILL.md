---
name: private-preview-link
description: Put a customer-facing page on the Menu Hauler site at a private, hard-to-guess address (menuhauler.com/preview/<venue>-<random>/) that opens without signing in, is hidden from search engines, and can be attached to an email. Use when the user says "put it on a custom link", "link I can attach to an email so they can preview", "push it to menuhauler". Not for the normal intake link (that is a signed-in staff tool, /intake/<token>).
---

# Private preview link

**Since 2026-12-18 prefer Customer links (`/links`):** a venue's normal link (`/intake/<token>`) can now show the till and online-store previews and a menu editor, chosen per venue by the team, with nothing the team did not tick sent to the browser (`filterPortal` in `worker/relay-worker.js`). The previews are the generic kit pages `public/kit/pos.html` and `public/kit/store.html` (source `kit/`), which read the venue's saved pack from the public link API (`?t=<token>`), so no per-venue files are needed. Use the `/preview/<folder>` route below only for a one-off static page.

How the static route works (already built in `worker/relay-worker.js`, 18 Dec 2026):
- `PUBLIC` lets `/preview/*` through without a session; the final asset branch fetches the file and adds `X-Robots-Tag: noindex, nofollow`.
- Files live in `public/preview/<venue>-<random>/` (`index.html` landing page, plus one file per preview, for example `pos.html`, `store.html`). The folder name is the secret: 12 random hex characters (`secrets.token_hex(6)`). Everything under `/preview/` is public, so **never put a page there that has anything private**, and never use a guessable folder name.
- Each page carries `<meta name="robots" content="noindex,nofollow">` and a small fixed "All previews" link (landing page: `/preview/<folder>/`). Use absolute links (`/preview/<folder>/pos`); the asset server serves `pos.html` at `/pos`.
- Pages must be self-contained (inline CSS/JS; Google Fonts is fine).

## Steps for a new venue
1. Build the pages (`customer-demo-builder`).
2. `public/preview/<venue>-<random>/`: write `index.html` (dark, same tokens as the previews: two cards linking to the pages, one line saying nothing is sent or charged and that photos, logo, banner and colours will be added) and copy the pages in, adding the noindex meta and the "All previews" link. The existing folder `coolangatta-677fb19d1168` is the pattern to copy.
3. No Worker change is needed for further venues (the route already covers `/preview/`).
4. The user pushes (Cloudflare deploys on push). Give the exact commands, one per code block, starting with `cd` to the project folder (a terminal opened in `C:\WINDOWS\system32` gives "not a git repository"): `git add public/preview`, a `git commit -m "..."`, `git push`. Never run git yourself (see `commit-commands`).
5. After the deploy, check the link in a **private window**: it must load with no login. If it redirects to a sign-in, a Cloudflare Access rule is in front of the site: add a bypass for `/preview/*` (same as the one for `/legal/*`).
6. Give the user the landing link for the email and the direct page links.

## To update a preview
Overwrite the file in the same folder (the link stays the same) and ask the user to push again. The claude.ai artifact copies (private to the owner) are for checking only; they are not the customer link.

## Gotchas
- **The privacy plugin refuses any shell command that reads `worker/relay-worker.js`** (it holds an email address): `node --check`, `grep`, `git diff` on it all fail. Use the Read, Grep and Edit tools on that file, and verify an edit by reading it back.
- The artifact tool cannot make an artifact public; only the Menu Hauler folder gives a link a customer can open.
- Revoking a preview = delete the folder and push.

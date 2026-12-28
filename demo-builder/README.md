# demo-builder

Tools for building the customer previews (interactive POS and online store) from a venue's menu import and its real till layout.
See the project skill `customer-demo-builder` for the full steps and `oolio-ui-match` (personal skills) for the exact styling values.

**Normal route (since 2026-12-18): the Customer links page (`/links`)** builds the preview pack in the browser (a JavaScript version of `build_menu.py` and an automatic till layout) and the venue's link shows the previews and a menu editor. The pages it uses are `kit/pos.html` and `kit/store.html` (copied to `public/kit/` by `scripts/build_apps.py`); they are the source now. Edit those, not the templates below.

**Pushing from Claude:** `push_pack.py` sends a venue's pack (menu.json + layout.json, optional secs.json) to its customer link, so the page is pre-filled and no CSVs are needed. It needs `MENUHAULER_PUSH_KEY` in the environment (same value as the `PUSH_KEY` secret in Cloudflare). `--dry-run` checks the pack without sending.

Files
- `push_pack.py`    : push the pack to the site (see above)
- `build_menu.py`   : import CSV + modifier groups CSV -> menu.json (the same rules `src/pages/links.html` uses)
- `build_layout.py` : the venue's real till pages (typed in from Office) -> layout.json (worked example inside). Drop the result into Customer links as the "till layout" file.
- `make_kit.py`     : the one-off that turned the two templates below into the kit pages (kept for history)
- `pos_template.html`, `store_template.html` : the original standalone previews with `__MENU__`, `__LAYOUT__` and `__SECS__` placeholders (assemble by replacing them with the JSON; replace `</` with `<\/` inside the JSON first). Use for a one-off static copy.

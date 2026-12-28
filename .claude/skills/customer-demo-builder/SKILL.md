---
name: customer-demo-builder
description: Build the two interactive customer previews for a venue - a working POS (laid out exactly like their real till) and an online store - from their menu import and their real Office layout, matched to Oolio's real styling, ready to attach to an email. Use when the user says "make a prefab till they can try", "demo of their menu", "preview for [venue]", "follow-up with a link to their till and online store", or asks to restyle/extend those previews.
---

# Customer demo builder

**Push it to the site (2026-12-18): this is the normal finish.** After reading the real till layout from Office (step 2) and building `menu.json` / `layout.json` (step 3), run `python -I demo-builder/push_pack.py --venue "<part of the venue name>" --menu menu.json --layout layout.json [--secs secs.json] [--colour "#hex"] --note "Built from the Office layout, <date>" --show` from the project folder. **A link only shows the blocks that are ticked**: without `--show`, a link set to the Pre-work blocks keeps hiding the till, online store and menu editor even after a successful push (the script prints a note, and the Customer links page shows a "venue cannot see this yet" warning with a button). `--show` adds those three blocks and never removes any. After pushing, always verify as a venue would: open the venue's link signed out and check the cards appear. In a session that started before the key was set, the key can be read for one run from the Windows user variable into the process environment, without printing it. It needs the key in the environment variable `MENUHAULER_PUSH_KEY` (same value as the `PUSH_KEY` secret in Cloudflare; never print it, never write it to a file, never commit it). It finds the venue by name, keeps a live link or makes one only when there is none (it never replaces a live link), and saves the pack on that link. The Customer links page then shows "Preview ready, Built by Claude" with no CSV needed, the venue's link has the till, online store and menu editor (once those blocks are ticked), and `--dry-run` checks the pack without sending. If the variable is missing, tell the user the two one-off setup steps (below) instead of asking for the key in chat. Brand details already set on the page (colour, logo, banner) are kept on a re-push; pass `--colour`, `--name` or `--address` to change them. Logo and banner pictures are added on the Customer links page.
One-off setup: (1) make a key (`-join ((48..57)+(97..122) | Get-Random -Count 40 | ForEach-Object {[char]$_})` in PowerShell); (2) Cloudflare dashboard, `menurunner` > Settings > Variables and Secrets > add secret `PUSH_KEY` with that value and deploy; (3) `[Environment]::SetEnvironmentVariable('MENUHAULER_PUSH_KEY','<the key>','User')`, then open a new terminal / restart Claude so sessions see it. Verify with `--dry-run`, then a real push, then open `/links`.

**Preferred way since 2026-12-18: Customer links (`/links`).** For a new venue, do not hand-build pages. Open Customer links, pick the venue, make its link, tick the blocks the venue should see (presets: Pre-work, Training, Go-live), drop the venue's Oolio import CSV and modifier-groups CSV (and a layout JSON if you have read the real till layout), set the brand (accent colour, logo or banner), press **Build and save the preview**, then check the frame "What the venue sees". The venue's link then has the interactive till and online store (`/kit/pos.html`, `/kit/store.html`, which read the saved pack), and a menu editor whose "Send my changes" shows up under **Changes from the venue** (before/after, Download CSV for the Menu Update page, Apply to the preview) and in the bell. Design: `docs/superpowers/specs/2026-12-18-customer-links-design.md`. Tests: `tests/_test-portal.html` (worker) and `tests/_test-links.html` (helpers). Steps 2 (read the real layout from Office) and the styling rules below still apply; only steps 3 to 5 are replaced by the page. The hand-built route below is for a one-off static copy.

Result of the hand-built route: two single-file pages (POS preview, online store preview) plus a private link the customer can open without signing in. First proven on Coolangatta Pizzeria (18 Dec 2026): files are in `exports/Local Pizzeria Coolangatta menu/`.

Related skills: `oolio-ui-match` (exact values and how to measure), `oolio-office-browser` / `oolio-office-map` (Office), `oolio-till-qa` (till rules), `private-preview-link` (hosting), `schedule-one-off-task`, `commit-commands`, and the plugin's `oolio-follow-up-email` for the onboarding email.

## 1. Inputs
- The venue's combined Oolio One import CSV and its modifier-groups CSV (`exports/<Venue> menu/`). If they only have a PDF, run the menu converter first.
- The Office URL (`https://office.oolio.io/<orgId>/...`) and a Chrome sign-in the user has done. Read-only.
- Optional: a live online store slug to copy styling from (if the venue's own store is not published).

## 2. Read the REAL layout from Office (Claude in Chrome, read-only; follow `oolio-office-browser`)
1. Items > Menus: note the menus and product counts (Standard Menu = till, "Online Menu (draft)" = online store). The count should equal the import's product count.
2. Standard Menu > **Layouts** tab. Note Columns x Rows (6 x 6 on the example), the layout tabs (Default, Mpos Menu...), then click **each page tab on the right**, screenshot, and write down every tile in slot order with its colour. Empty slots matter. Scroll down in the grid for **SCREEN 2/3**. A link tile (for example Wine) opens its sub-page with one click; take care not to double-click an empty slot (it opens an "Add Product" menu: press Escape). Slot 36 of each screen is the arrows.
3. Left tree: a category without the orange link icon has products **not on the layout** (list them for the user: it is a real gap). "Added (90 of 91)" gives the count.
4. Online Menu (draft) > Layouts > **Online Store**: section tabs and, with `get_page_text`, every item in order with its description. Online > Stores shows whether the store is enabled and published (it was not for the example: "No Published Menus"); there are no product photos in a draft. Flag typos you see (for example "Deseret").
5. Do not change anything. Close the tabs you opened.

## 3. Build the data (in `demo-builder/`)
- `python -I build_menu.py <folder> "<import>.csv" "<modifier groups>.csv" menu.json`. It reads UTF-8-BOM CSVs, repairs bad characters, makes sizes from the `Variant` rows, groups option groups (a new group starts whenever the group name changes; linked products are on the first row; Required? "Yes" and Maximum give the rules) and prints any group-linked product name it cannot find. Vegan items in `Pizza` are moved to a "Vegan Pizza" category.
- Edit `build_layout.py`'s `pages` list to the venue's real tiles from step 2 and run it: it prints **unmatched tiles** (fix names; Office may add "(Vg)") and **products not on the layout**.
- Apply any price changes the venue confirmed after the import (the example used the 4 Dec answers: Hot Honey $3 and so on) and say so.

## 4. Assemble and test
- `pos_template.html` (`__MENU__`, `__LAYOUT__`) and `store_template.html` (`__MENU__`, `__SECS__` = online sections with product names; section lists come from step 2.4). Replace `</` with `<\/` inside the JSON. Write the result to a throwaway folder per page and serve it on 127.0.0.1 (`python -I -m http.server <port> --bind 127.0.0.1`); stop the server afterwards by its process id.
- Test in the built-in browser with real calls (do not just load): POS: add a pizza, add an extra from the white option tiles, add a sized item with a required group (the full-screen pop-up), go to Wine and back, page to screen 2, Pay with card and cash, Send then open the Open tab and reopen the order. Store: size and required group enforced, cart, delivery without an address shows the red error, checkout, confirmation. Console must be clean. Resize the preview pane to 800x400 and **reload** to see the scaled stage; reset to desktop.
- Match styling to the real screens with `oolio-ui-match`. The Coolangatta files are already matched: copy them and swap the data and BRAND constants.

## 5. Publish
- claude.ai artifact: `publish_files` with `index.html` (private to the owner; say "created/updated", never "published"; you cannot share it). Keep the artifact slugs so republishing updates in place (need `base_version` from `get_artifact`).
- Customer link: `private-preview-link` (a hard-to-guess folder on the Menu Hauler site). The user runs the git commands; end with `commit-commands`.

## 6. Email (the plugin's `oolio-follow-up-email` has the onboarding template; this is the extra part)
Short, plain wording for an owner who may not read English easily. Include: the preview link and "tap around freely, nothing is sent or charged"; ask them to reply with (1) photos of their food (best, biggest), (2) logo (PNG, or a photo if that is all they have), (3) brand colours or a link to their site/socials; ask for any other online menu link; the pre-work, training and install dates as weekday + date + year (check the weekday); the help line and help email from the template. Do not invent dates: leave XXXXX.

## 7. Facts to tell the user every time
- Which screens were copied exactly and which were inferred (the online cart and checkout until a store that is open has been read).
- Products missing from their till layout and any Office typos.
- Prices come from the import (plus confirmed changes), not from Office; vegan items and drinks may still be unconfirmed.
- What is not interactive (discounts, surcharges, customers, print, split payments, order tracking).

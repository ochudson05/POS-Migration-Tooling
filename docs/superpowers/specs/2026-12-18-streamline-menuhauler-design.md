# Streamline Menu Hauler: shared venue layer and fixed tool bar

## Intent
One connected app. Pick a venue once; every tool opens on that venue's saved data (Cloudflare D1 via window.OolioVenues) and every tool is one click from any other.

## Goals
- Every tool reads/saves against the active venue and reloads when it changes.
- One venue picker (#lx-venue), visible in every view, including the Photo Finder/tool map frames, Page Planner and Knowledge.
- One fixed tool bar, same on every page; per-user access from /admin still hides tools.

## Non-goals
- Redesigning tool internals. Changing Worker access enforcement.

## Constraints
- Tool keys are listed in 5 places (shell.js, hosted.js, admin.html, relay-worker.js, build_apps.py).
- Venue-blind tools today: Restaurant Lookup, Photo Finder, Photo Editor, Upscale and GIF, Image to Word, Menu Update, Page Planner, Customer links, Knowledge.

## Approaches
1. (chosen) Shared venue layer on window.OolioVenues + flat tool bar; migrate tools in stages.
2. Per-tool venue pickers synced by events: more duplicate UI.
3. Rewrite as a single-page framework: too large, risks regressions.

## Calls made by me (correct if wrong)
- Page Planner stays restricted to its two accounts (Worker-enforced); it is shown in the bar only for them.
- Photo tools that have no venue data (editor, upscale) only show the active venue name and save output under its folder name.

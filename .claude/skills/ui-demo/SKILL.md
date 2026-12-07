---
name: ui-demo
description: Record a short walkthrough video (WebM) of one of the tools - visible cursor, click rings, typed text and on-screen captions - for venue training, onboarding staff, a help guide or showing someone a new feature. Runs headless Edge from Python with no Node, ffmpeg or installs. Use when the user asks for a demo video, screen recording, walkthrough clip, training video or "show how to do X" of a web page or tool.
---

# UI demo videos

Distilled from ECC `ui-demo` (Playwright). That needs Node, which this laptop doesn't have, so it's rebuilt on what's already here: `record_demo.py` in this folder drives headless Edge over the DevTools protocol with the scraper venv's `websockets`, and the browser itself encodes the WebM. Tested 2026-12-07.

For step-by-step **written** guides (screenshots + red boxes + Word/PDF), use the Guide Recorder extension instead. This skill is for moving video.

## Run it

```
%USERPROFILE%\.menu-scraper\venv\Scripts\python.exe .claude\skills\ui-demo\record_demo.py steps.json "exports\<Venue> menu\demo.webm"
```

Options: `--size 1280x800` (default; use 1920x1080 for full HD), `--show` to watch a real window.
Exit codes: 0 written, 2 rehearsal failed (a selector wasn't found; it prints the visible controls so you can fix the step).

Pages: open built pages straight from disk (`file:///C:/…/apps.html#map`), no server needed. If a page needs fetch/modules, serve the repo on `127.0.0.1` like `training/regress.py` does. The in-app browser pane refuses localhost, but headless Edge doesn't. Hosted pages behind sign-in won't work headless. Use the local build.

## Three phases (don't skip to recording)

1. **Discover**: open the page in the browser pane (or `read_page`) and write down the real selectors: ids, exact button text, which fields are `<select>` vs inputs, what appears only after a click. Don't guess.
2. **Rehearse**: the script does this automatically. It runs every step fast and checks every selector before recording anything.
3. **Record**: the same steps at human pace, with the cursor moving, click rings, typing a key at a time and captions. Then it encodes in the browser (takes about as long as the video).

## steps.json

Example (the selectors are made up, so find the real ones in Discover):

```json
[
  {"go": "file:///C:/…/apps.html#venues"},
  {"js": "localStorage.setItem('theme','light')"},
  {"say": "Search for the venue by name"},
  {"type": "Bar Alto", "into": "#venueSearch"},
  {"wait": 1},
  {"say": "Open it to see everything we know"},
  {"click": "text=Bar Alto"},
  {"scroll": "#timeline"},
  {"wait": 2}
]
```

`go`, `say` (caption until the next say; `""` hides it), `click` (CSS or `text=Exact label`), `type` + optional `into`, `key` (Enter, Tab, Escape, ArrowUp/Down, Backspace), `scroll`, `wait` (seconds), `js` (setup only).

## Making it good

- **Use demo data, never a real venue's or customer's details** if the video will be shared. Seed it with `js` steps (localStorage) or use a test venue.
- One task per video, 30-90 seconds. Start on the screen the viewer will recognise.
- Caption the *why* and the next action ("Tick the printers this venue uses"), not the obvious ("Click the button").
- Pause (`wait` 1-2 s) after anything changes on screen, so the viewer can see the result.
- Pick light or dark mode on purpose and keep it the same across a set of videos.
- Save into the venue's export folder (`exports\<Venue> menu\`) for venue-specific clips, or next to the guide/training doc otherwise.
- Check the result: play it back (open the `.webm` in Edge) or grab frames before sending it on.

## Limits

- No audio. The output is WebM (VP9), which plays in Edge/Chrome, Teams and most players. If someone needs MP4, convert it elsewhere. There's no ffmpeg here.
- Native dialogs (`alert`, file pickers, print) can't be recorded. Avoid them in the flow, or stub them with a `js` step.
- Only the page is recorded, not browser chrome or other windows.

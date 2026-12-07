# Chrome Web Store listing: Guide Recorder

Copy each part into the matching box in the Developer Dashboard (https://chrome.google.com/webstore/devconsole).

## Package
Upload `store/out/guide-recorder-1.0.0.zip` (made by `python store/build_zip.py`).

## Store listing tab

**Name** (from the manifest): Guide Recorder

**Summary** (from the manifest, 127 characters):
Turns your clicks into a step-by-step help guide: a screenshot with a red box round each button and the instruction underneath.

**Description:**
```
Make a help guide by doing the task once.

Press Start, click through the task in any website as normal, and press Stop. Guide Recorder turns every click into a step:
• a screenshot of the page with a red box round the button you clicked
• the instruction written underneath in plain English, e.g. "Click Save", "Open the Products tab", "Choose Coffee from the Category list"
• what you typed, shown exactly, as an example ("type what you need, for example 4.50") or left out, your choice per step

Then tidy it up in the editor:
• drag, resize or redraw any box
• reword any step, reorder steps, add text-only steps
• zoom each picture in on the box, add step numbers, change the box colour
• optionally record a video of the tab too, and jump from any step to that moment

Export as a Word document, a web page, or print to PDF.

Private by design: everything stays on your computer. No account, no sign-up, no tracking. Password fields are never recorded. Guide Recorder only records while you have pressed Start, and only the tab you are recording.

Good for software training, onboarding new staff, support replies, SOPs and handover notes.
```

**Category:** Productivity → Workflow & Planning (or "Tools" if that's offered)

**Language:** English

**Graphics:**
- Store icon: `icons/icon-128.png`
- Screenshots (1280×800): `store/out/screenshot-1.png` … `screenshot-4.png`
  1. A step with its red box, in the editor
  2. Typed values shown as an example
  3. The finished guide, exported
  4. Starting a recording
- Small promo tile (440×280): `store/out/promo-440x280.png`

## Privacy practices tab

**Single purpose:**
```
Records the user's clicks on the current tab, while they choose to record, and turns them into a step-by-step help guide with annotated screenshots that they can edit and export.
```

**Permission justifications:**
- **activeTab**: Starts a recording on the tab the user is looking at when they press Start.
- **scripting**: Adds a small script to the tab being recorded to see which button or field was clicked and what it is called. It only runs while recording.
- **storage**: Saves the recording state and editor settings.
- **unlimitedStorage**: Guides hold many screenshots and an optional video, kept locally in IndexedDB. These can go past the default storage limit.
- **tabCapture** (optional, asked only when the user ticks "record a video"): Records a video of the tab being recorded.
- **offscreen** (optional, with tabCapture): Chrome needs an offscreen document to run the video recorder in Manifest V3.
- **Host permission `<all_urls>`** (optional, asked the first time the user presses Start): chrome.tabs.captureVisibleTab only works with `<all_urls>` or activeTab. activeTab alone stops working when the recorded page navigates partway through a task, so the extension asks once, at first use. Nothing is read from any site unless a recording is running on that tab.
- **Remote code**: No, I am not using remote code. Everything is in the package, with no external scripts or eval.

**Data usage** (tick these):
- Website content: **yes** (screenshots of the recorded page, and text typed into fields while recording)
- User activity: **yes** (clicks while recording)
- Everything else (personally identifiable info, health, financial, authentication info, personal communications, location, web history): **no**

Then tick all three certifications. Data is not sold, not used for anything except the single purpose, and not used for creditworthiness or lending.

**Privacy policy URL:**
`https://menuhauler.com/legal/guide-recorder-privacy.html`
(This needs to be live and readable without signing in. See the checklist in README.md.)

## Distribution tab
- Visibility: **Unlisted** for team use (anyone with the link can install it). Switch to Public later if you want.
- Regions: all regions

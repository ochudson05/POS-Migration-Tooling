# Guide Recorder (Chrome extension)

Records a walkthrough of any website and turns it into a help guide. Each click becomes a step with:
- a screenshot of the page, with a red box drawn around the button you clicked
- the written instruction underneath, such as "Click **Save**", "Click the **Product name** field and type **Flat white**", "Choose **Drinks** from the **Category** list" or "Tick **GST free**"
- optionally, a video of the whole tab, so you can jump from any step to that moment in the video

Then you tidy it up in the editor and export it as **Word (.docx)**, a **web page (.html)** or **Print / PDF**.

## Install (one time)
1. In Chrome, go to `chrome://extensions`.
2. Turn on **Developer mode** (top right).
3. Click **Load unpacked** and pick this `guide-recorder` folder.
4. Pin it: click the puzzle piece in the Chrome toolbar, then the pin next to **Guide Recorder**.

If **Developer mode** or **Load unpacked** is greyed out, your work laptop's Chrome policy blocks unpacked extensions. IT would need to allow it, or the extension has to go through the Chrome Web Store as an unlisted item.

Keyboard shortcuts: **Alt+Shift+1** starts and stops, **Alt+Shift+2** pauses. (Alt+Shift+R was dropped because Chrome uses it for reading mode.) Chrome only applies these when the extension is first installed, and leaves one blank if another extension already uses it. To change them, or after updating from an older copy, go to `chrome://extensions/shortcuts`. The popup always shows the shortcuts that are actually set.

After you change any file in this folder, press the reload arrow on the extension's card in `chrome://extensions`.

The first time you press **Start recording**, Chrome asks to let Guide Recorder "read and change data on websites". Choose **Allow**. Chrome needs this to take the screenshots, and it only asks once. Ticking the video box asks once more, for the tab video.

## Record
1. Open the page where the guide starts (for example Oolio back office, already logged in).
2. Click the Guide Recorder icon, give the guide a name and press **Start recording**. Tick **Also record a video of the tab** if you want a video too.
3. Do the task normally. A red outline flashes on each thing you click, and the icon shows the step count.
4. Use **Pause** (Alt+Shift+2) for anything you don't want in the guide.
5. Click the icon and press **Stop and edit the guide** (or Alt+Shift+1). The editor opens.

Notes:
- The first step is always "Go to <page>", with a screenshot of where you started.
- Typed text is added to that field's step once you leave the field. **Passwords are never recorded**; that step just says "Enter the password".
- Switching tabs in the same window keeps recording the tab you switch to. The video stays on the tab where you started.
- Chrome blocks recording on `chrome://` pages and the Web Store.

## Edit
- **Box**: drag it to move, drag a corner to resize, or drag anywhere on the picture to draw a new one. **Remove box** takes it off.
- **Text**: click to edit. Ctrl+B makes text bold (bold words show as bold in every export).
- **↑ ↓** reorder, **Delete** removes a step (with Undo), **+ Add a text step** inserts a step with words only.
- **Typed values**: a step where you typed or picked something shows **Exact / Example / Hidden** buttons:
  - Exact: "Click the **Price** field and type **5**"
  - Example: "…type what you need, for example **5**"
  - Hidden: "…type what you need"
  The **Typed values** menu in the toolbar sets all steps at once and becomes the default for new recordings. Only the value part of the sentence changes, so your other edits stay.
- Button names are turned into plain English: code names like `bk-button` become "Back", icons (trash, pencil, ⋮, ×) become "Delete", "Edit", "More options", "Close", and SHOUTING becomes Sentence case. If a button has no name at all, the step says where it is ("Click the icon at the top right of the page"). The word lists are in `wording.js` if something new needs adding.
- **Guide settings** (box colour and thickness, Zoom to box, Numbers on box, Typed values) are in the popup before you start, and each guide keeps its own. Changing one in the editor asks first, because it changes the whole guide and there's no undo. Tick "Also use this for new guides" to make it the default.
- Toolbar: box colour and thickness, **Zoom in on the box** (crops each picture around the box), **Step number on the box**.
- Everything saves automatically in Chrome on this computer. **My guides** on the left lists every guide you've recorded.

## Share it in Menu Hauler
Choose **Web page** in the editor, then drop that .html file on the **Guides** tab on menuhauler.com (or on Home, which passes it to Guides). There you can:
- attach it to venues and to Setup Tracker and Training Session steps (it shows under the step's help.oolio.com links),
- tick **Show it on the venue link** so the venue's staff can follow it without signing in (only the venues it's attached to, or every venue),
- keep a copy of the steps in the knowledge vault, edit the wording, and download it again as a web page.
The extension itself doesn't change: the web page is the hand-over. Who can add guides is the **Guides** tick on /admin; everyone signed in can read them.

## Files
| File | What it does |
|---|---|
| manifest.json | Extension setup and permissions |
| background.js | Starts and stops recording, takes the screenshots, saves steps |
| content.js | Runs in the recorded page: works out what was clicked and what to call it |
| offscreen.html/js | Records the tab video when it's ticked |
| popup.html/js | The toolbar popup |
| editor.html/js | Guide library and editor |
| export.js | Draws the box into each picture; builds the Word, HTML and print versions (no libraries, works offline) |
| db.js | Storage (IndexedDB) shared by all of the above |

Tests: serve the project folder and open `tests/_test-guide-recorder.html`. It checks the exports and the step wording. The clicks need real mouse events, so it is driven by a DevTools script (see the commit that added it).

## Publishing to the Chrome Web Store
Everything for the listing is in `store/`:
- `LISTING.md`: the text for every box in the Developer Dashboard (description, single purpose, permission reasons, data usage answers).
- `out/`: the icons, the promo tile, four 1280×800 screenshots and the upload zip.
- `make_assets.py`: rebuilds the icons and images (run it after changing the editor's look). `build_zip.py` rebuilds the zip.
- The privacy policy is `public/legal/guide-recorder-privacy.html` in this repo, served at `https://menuhauler.com/legal/guide-recorder-privacy.html` once deployed.

Checklist:
1. Get the OK to publish (it was built for work) and decide whose name it goes under.
2. Deploy the site so the privacy policy is live. Check it opens in a private window without signing in (Cloudflare Access needs a Bypass rule for `/legal/*`).
3. Register at https://chrome.google.com/webstore/devconsole (US$5 once, 2-step verification on, trader or non-trader declaration).
4. New item → upload `store/out/guide-recorder-<version>.zip` → fill in the tabs from `LISTING.md` → Visibility **Unlisted** → Submit for review.
5. For each update: bump `version` in manifest.json, run `python store/build_zip.py`, and upload the new zip.

The same zip can also go to Microsoft Edge Add-ons (https://partner.microsoft.com/dashboard/microsoftedge, free).

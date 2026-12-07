"""Makes the zip to upload to the Chrome Web Store (and Edge Add-ons): just the files the extension needs.

    python build_zip.py      ->  store/out/guide-recorder-<version>.zip

Bump "version" in manifest.json before each new upload; the store refuses the same version twice.
"""
import json, os, zipfile

STORE = os.path.dirname(os.path.abspath(__file__))
EXT = os.path.dirname(STORE)
FILES = ["manifest.json", "background.js", "content.js", "wording.js", "settings.js", "db.js", "export.js",
         "editor.html", "editor.js", "popup.html", "popup.js", "offscreen.html", "offscreen.js",
         "icons/icon-16.png", "icons/icon-32.png", "icons/icon-48.png", "icons/icon-128.png"]

manifest = json.load(open(os.path.join(EXT, "manifest.json"), encoding="utf-8"))
# every file the manifest or pages point to must be in the list
for f in FILES:
    assert os.path.isfile(os.path.join(EXT, f)), "missing " + f
for p in list(manifest.get("icons", {}).values()) + list(manifest["action"].get("default_icon", {}).values()) + \
        [manifest["background"]["service_worker"], manifest["action"]["default_popup"]]:
    assert p in FILES, p + " is used by manifest.json but not packed"
os.makedirs(os.path.join(STORE, "out"), exist_ok=True)
out = os.path.join(STORE, "out", f"guide-recorder-{manifest['version']}.zip")
with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
    for f in FILES:
        z.write(os.path.join(EXT, f), f)
print("wrote", os.path.relpath(out, EXT), os.path.getsize(out) // 1024, "KB,", len(FILES), "files")

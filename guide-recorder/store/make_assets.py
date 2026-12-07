"""Builds the Chrome Web Store artwork for Guide Recorder, using headless Chrome (no image libraries needed).

    python make_assets.py http://127.0.0.1:8768        (a static server on the project folder)

Needs the `websockets` package (the menu-scraper venv has it). Writes:
    ../icons/icon-16.png, -32, -48, -128           the extension icons (used by manifest.json)
    out/promo-440x280.png                          small promo tile
    out/screenshot-1..4.png                        1280x800 store screenshots
The screenshots use demo-site.html, a made-up café back office, so no real customer's system is shown.
"""
import asyncio, base64, json, os, subprocess, sys, time, urllib.request
import websockets

BASE = sys.argv[1].rstrip("/") if len(sys.argv) > 1 else "http://127.0.0.1:8768"
STORE = os.path.dirname(os.path.abspath(__file__))
EXT = os.path.dirname(STORE)
OUT = os.path.join(STORE, "out")
ICONS = os.path.join(EXT, "icons")
CHROME = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
ROOT = BASE + "/guide-recorder"
PORT = 9338


def save(path, b64):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    open(path, "wb").write(base64.b64decode(b64.split(",")[-1]))
    print("wrote", os.path.relpath(path, EXT))


async def main():
    profile = os.path.join(os.environ.get("TEMP", STORE), f"gr-assets-{int(time.time())}")
    proc = subprocess.Popen([CHROME, "--headless=new", f"--remote-debugging-port={PORT}", f"--user-data-dir={profile}",
                             "--hide-scrollbars", "about:blank"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        for _ in range(50):
            try:
                page = [t for t in json.load(urllib.request.urlopen(f"http://127.0.0.1:{PORT}/json")) if t["type"] == "page"][0]
                break
            except Exception:
                time.sleep(0.2)
        async with websockets.connect(page["webSocketDebuggerUrl"], max_size=500_000_000) as ws:
            n = 0

            async def cmd(method, **params):
                nonlocal n
                n += 1
                me = n
                await ws.send(json.dumps({"id": me, "method": method, "params": params}))
                while True:
                    m = json.loads(await ws.recv())
                    if m.get("id") == me:
                        if "error" in m:
                            raise RuntimeError(m["error"])
                        return m["result"]

            async def ev(expr):
                r = await cmd("Runtime.evaluate", expression=expr, awaitPromise=True, returnByValue=True)
                if "exceptionDetails" in r:
                    raise RuntimeError(r["exceptionDetails"].get("exception", {}).get("description", r["exceptionDetails"]))
                return r["result"].get("value")

            async def go(url, w=1280, h=800, wait=1.2):
                await cmd("Emulation.setDeviceMetricsOverride", width=w, height=h, deviceScaleFactor=1, mobile=False)
                await cmd("Page.navigate", url=url)
                await asyncio.sleep(wait)

            async def shot(clip=None):
                p = {"format": "png"}
                if clip:
                    p["clip"] = {**clip, "scale": 1}
                return (await cmd("Page.captureScreenshot", **p))["data"]

            await cmd("Page.enable")
            await cmd("Runtime.enable")

            # ---- icons and promo tile ----
            await go(ROOT + "/store/art.html", 900, 600)
            for size in (16, 32, 48, 128):
                save(os.path.join(ICONS, f"icon-{size}.png"), await ev(f"icon({size}).toDataURL('image/png')"))
            box = await ev("(()=>{const r=document.getElementById('promo').getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height}})()")
            save(os.path.join(OUT, "promo-440x280.png"), await shot(box))

            # ---- "record" a demo guide on the made-up back office ----
            await go(ROOT + "/store/demo-site.html", 1280, 720)
            plan = [
                ("dash", {}, None, "Go to **Harbour Café back office**", {}),
                ("dash", {}, "#nav-products", "Click **Products**", {}),
                ("list", {}, "#add", "Click **Add product**", {}),
                ("form", {"name": "Flat white"}, "#name", "Click the **Product name** field and type **Flat white**",
                 {"vkind": "type", "value": "Flat white", "field": "Product name", "vmode": "exact"}),
                ("form", {"name": "Flat white", "price": "4.50"}, "#price",
                 "Click the **Price** field and type what you need, for example **4.50**",
                 {"vkind": "type", "value": "4.50", "field": "Price", "vmode": "example"}),
                ("form", {"name": "Flat white", "price": "4.50", "cat": "Coffee"}, "#cat", "Choose **Coffee** from the **Category** list",
                 {"vkind": "choose", "value": "Coffee", "field": "Category", "vmode": "exact"}),
                ("form", {"name": "Flat white", "price": "4.50", "cat": "Coffee"}, "#save", "Click **Save**", {}),
            ]
            steps = []
            for i, (view, fill, sel, text, extra) in enumerate(plan):
                await ev(f"show({json.dumps(view)}, {json.dumps(fill)})")
                await asyncio.sleep(0.15)
                rect = await ev(f"rectOf({json.dumps(sel)})") if sel else None
                img = await shot()
                steps.append({"id": f"demo-{i}", "order": i + 1, "t": i * 4.0, "rect": rect, "vw": 1280,
                              "url": "https://backoffice.harbourcafe.example/products", "text": text, "img64": img, **extra})
            steps.append({"id": "demo-x", "order": 99, "t": None, "rect": None, "img64": None,
                          "text": "**Flat white** now shows in the **Products** list, ready to sell."})

            # ---- load it into the editor ----
            await go(ROOT + "/editor.html", wait=1.0)
            await ev("""(async()=>{
                const {db} = await import('./db.js');
                for (const g of await db.all('guides')) await db.deleteGuide(g.id);
                localStorage.setItem('gr-settings', JSON.stringify({color:'#e11d2e', width:4, crop:false, numbers:false, vmode:'exact'}));
                await db.put('guides', {id:'demo', title:'How to add a new product', intro:'Use this when the café starts selling something new. You need a manager login for the back office.', created: Date.now(), startUrl:'', video:false});
                return 1; })()""")
            for s in steps:
                payload = json.dumps(s)
                await ev(f"""(async()=>{{
                    const {{db}} = await import('./db.js');
                    const s = {payload};
                    s.guideId = 'demo';
                    s.img = s.img64 ? await (await fetch('data:image/png;base64,' + s.img64)).blob() : null;
                    delete s.img64;
                    await db.put('steps', s); return 1; }})()""")
            await go(ROOT + "/editor.html#demo", wait=1.5)

            # 1: a step with its red box
            await ev("window.scrollTo(0, document.querySelectorAll('.step')[2].offsetTop - 70)")
            await asyncio.sleep(0.4)
            save(os.path.join(OUT, "screenshot-1.png"), await shot())
            # 2: typed values shown as an example
            await ev("window.scrollTo(0, document.querySelectorAll('.step')[4].offsetTop - 70)")
            await asyncio.sleep(0.4)
            save(os.path.join(OUT, "screenshot-2.png"), await shot())

            # 3: the finished guide, as exported (step numbers and zoom on)
            html = await ev("""(async()=>{
                const {db} = await import('./db.js'); const x = await import('./export.js');
                const g = await db.get('guides','demo'); const st = await db.steps('demo');
                return x.buildHtml(g, st, {color:'#e11d2e', width:4, crop:true, numbers:true}); })()""")
            await go("about:blank", wait=0.3)
            await ev(f"document.open(); document.write({json.dumps(html)}); document.close(); 1")
            await asyncio.sleep(0.8)
            await ev("window.scrollTo(0, document.querySelectorAll('.step')[1].offsetTop - 24)")
            await asyncio.sleep(0.3)
            save(os.path.join(OUT, "screenshot-3.png"), await shot())

            # 4: the toolbar popup over the page being recorded
            await go(ROOT + "/store/demo-site.html", wait=0.8)
            await ev("""(()=>{ show('list');
                const f = document.createElement('iframe'); f.src = '../popup.html';
                f.style.cssText = 'position:fixed;right:24px;top:8px;width:332px;height:318px;border:0;border-radius:10px;box-shadow:0 14px 40px #0005;background:#fff;z-index:9';
                document.body.appendChild(f); return 1; })()""")
            await asyncio.sleep(1.0)
            await ev("(()=>{const d=document.querySelector('iframe').contentDocument; d.getElementById('title').value='How to add a new product'; return 1})()")
            await asyncio.sleep(0.2)
            save(os.path.join(OUT, "screenshot-4.png"), await shot())
    finally:
        subprocess.run(["taskkill", "/T", "/F", "/PID", str(proc.pid)], capture_output=True)


asyncio.run(main())

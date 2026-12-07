"""Record a demo video of a web page flow, with a visible cursor and captions. No Node, ffmpeg or installs needed.

    %USERPROFILE%\\.menu-scraper\\venv\\Scripts\\python.exe record_demo.py steps.json out.webm [--size 1280x800] [--show]

Drives headless Edge/Chrome over the DevTools protocol (needs the `websockets` package, which the scraper venv has),
captures frames with Page.startScreencast, then has the browser itself turn the frames into a WebM
(canvas.captureStream + MediaRecorder), so nothing else has to be installed.

steps.json is a list; each step is one object:
    {"go": "file:///C:/.../apps.html#map"}           open a page (file:// or http://127.0.0.1:PORT/...)
    {"say": "Pick the venue"}                       caption at the bottom (stays until the next say; "" hides it)
    {"click": "#venueSearch"}                       move the cursor to the element, then click it
    {"click": "text=Save changes"}                  ... or the first visible button/link/label with that text
    {"type": "Bar Alto", "into": "#venueSearch"}    click the field, then type at human speed
    {"key": "Enter"}                                press a key (Enter, Tab, Escape, ArrowDown)
    {"scroll": "#results"}                          scroll an element into view
    {"wait": 1.5}                                   pause (seconds)
    {"js": "document.body.classList.add('dark')"}   run a line of JavaScript (setup only, not shown as an action)

It rehearses first: every selector is checked before recording, and a missing one stops with a list of what is on
the page (exit code 2). Pass --show to watch a visible window instead of headless.
"""
import asyncio, base64, json, os, shutil, socket, subprocess, sys, tempfile, time, urllib.request
from pathlib import Path

import websockets

CURSOR_JS = r"""
(() => {
  if (window.__demo) return;
  const mk = () => {
    if (!document.body || document.getElementById('__demoCursor')) return;
    const c = document.createElement('div'); c.id = '__demoCursor';
    c.style.cssText = 'position:fixed;left:-40px;top:-40px;width:22px;height:22px;z-index:2147483647;pointer-events:none;transition:left .6s cubic-bezier(.3,.7,.3,1),top .6s cubic-bezier(.3,.7,.3,1)';
    c.innerHTML = '<svg width="22" height="22" viewBox="0 0 24 24"><path d="M3 2l7 19 2.5-7.5L20 11z" fill="#111" stroke="#fff" stroke-width="1.5"/></svg>';
    const r = document.createElement('div'); r.id = '__demoRing';
    r.style.cssText = 'position:fixed;width:34px;height:34px;margin:-17px 0 0 -17px;border:3px solid #e11;border-radius:50%;z-index:2147483646;pointer-events:none;opacity:0;transition:opacity .15s,transform .35s;transform:scale(.4)';
    const s = document.createElement('div'); s.id = '__demoSay';
    s.style.cssText = 'position:fixed;left:50%;bottom:28px;transform:translateX(-50%);max-width:80%;padding:10px 18px;border-radius:10px;background:rgba(17,17,17,.85);color:#fff;font:600 18px/1.35 system-ui,Segoe UI,sans-serif;z-index:2147483645;pointer-events:none;display:none;text-align:center';
    document.body.append(c, r, s);
    if (window.__demoPos) { c.style.transition = 'none'; c.style.left = window.__demoPos[0] + 'px'; c.style.top = window.__demoPos[1] + 'px'; }
  };
  window.__demo = {
    find(sel) {
      let el = null;
      if (sel.startsWith('text=')) {
        const want = sel.slice(5).trim().toLowerCase();
        el = [...document.querySelectorAll('button,a,label,summary,[role=button],[role=tab],option,li,td,span,div')]
          .find(e => e.offsetParent !== null && (e.innerText || e.value || '').trim().toLowerCase() === want)
          || [...document.querySelectorAll('button,a,label,summary,[role=button],[role=tab]')]
          .find(e => e.offsetParent !== null && (e.innerText || '').trim().toLowerCase().includes(want));
      } else { try { el = document.querySelector(sel); } catch (e) {} }
      return el;
    },
    rect(sel) {
      mk(); const el = this.find(sel); if (!el) return null;
      el.scrollIntoView({ block: 'center', inline: 'center' });
      const b = el.getBoundingClientRect();
      if (!b.width && !b.height) return null;
      return [b.left + b.width / 2, b.top + Math.min(b.height / 2, 18)];
    },
    move(x, y) { mk(); const c = document.getElementById('__demoCursor'); c.style.transition = ''; c.style.left = x + 'px'; c.style.top = y + 'px'; window.__demoPos = [x, y]; },
    ring(x, y) { const r = document.getElementById('__demoRing'); r.style.left = x + 'px'; r.style.top = y + 'px'; r.style.opacity = '1'; r.style.transform = 'scale(1)'; setTimeout(() => { r.style.opacity = '0'; r.style.transform = 'scale(.4)'; }, 380); },
    say(t) { mk(); const s = document.getElementById('__demoSay'); s.textContent = t; s.style.display = t ? 'block' : 'none'; window.__demoSayText = t; },
    visible() {
      return [...document.querySelectorAll('button,input,select,textarea,a,[role=button],[role=tab]')].filter(e => e.offsetParent !== null)
        .slice(0, 60).map(e => e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + ' "' + ((e.innerText || e.value || e.placeholder || e.title || '').trim().slice(0, 40)) + '"');
    }
  };
  const again = () => { mk(); if (window.__demoSayText) window.__demo.say(window.__demoSayText); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', again); else again();
})();
"""

ENCODE_JS = r"""
(async (fps) => {
  const frames = window.__frames, out = document.createElement('canvas');
  const first = new Image(); first.src = 'data:image/jpeg;base64,' + frames[0][1]; await first.decode();
  out.width = first.naturalWidth; out.height = first.naturalHeight;
  const g = out.getContext('2d'); g.drawImage(first, 0, 0);
  const types = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
  const type = types.find(t => MediaRecorder.isTypeSupported(t));
  const rec = new MediaRecorder(out.captureStream(fps), { mimeType: type, videoBitsPerSecond: 4e6 });
  const parts = []; rec.ondataavailable = e => e.data.size && parts.push(e.data);
  const done = new Promise(r => rec.onstop = r);
  rec.start(1000);
  const t0 = performance.now(), base = frames[0][0];
  for (let i = 0; i < frames.length; i++) {
    const img = new Image(); img.src = 'data:image/jpeg;base64,' + frames[i][1]; await img.decode();
    const due = (frames[i][0] - base) * 1000, wait = due - (performance.now() - t0);
    if (wait > 0) await new Promise(r => setTimeout(r, wait));
    g.drawImage(img, 0, 0);
  }
  await new Promise(r => setTimeout(r, 1200));   // hold the last frame
  rec.stop(); await done;
  const buf = new Uint8Array(await new Blob(parts, { type }).arrayBuffer());
  let s = ''; for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
  return btoa(s);
})
"""


def _vint(b, i):
    """EBML variable-length number at b[i] -> (value, length, all_ones)."""
    first, n = b[i], 1
    while n <= 8 and not first & (0x80 >> (n - 1)):
        n += 1
    v = first & (0xFF >> n)
    for k in range(1, n):
        v = (v << 8) | b[i + k]
    return v, n, v == (1 << (7 * n)) - 1


def _size(v):
    return bytes([0x01]) + v.to_bytes(7, "big")       # 8-byte size (marker 0x01), fits anything


def add_duration(data, ms):
    """MediaRecorder WebMs have no Duration, so some players can't show length or seek. Add it to Segment > Info."""
    import struct
    b = bytearray(data)
    i = 4 + _vint(b, 4)[1] + _vint(b, 4)[0]           # skip the EBML header
    if b[i:i + 4] != b"\x18\x53\x80\x67":
        return data
    seg_size, sn, seg_unknown = _vint(b, i + 4)
    j = i + 4 + sn
    while j < len(b) - 8:
        eid_len = _vint(b, j)[1]
        eid = bytes(b[j:j + eid_len])
        size, n, _ = _vint(b, j + eid_len)
        body = j + eid_len + n
        if eid == b"\x15\x49\xa9\x66":                # Info
            if b"\x44\x89" in b[body:body + size]:
                return data
            dur = b"\x44\x89\x88" + struct.pack(">d", float(ms))
            new = b"\x15\x49\xa9\x66" + _size(size + len(dur)) + b[body:body + size] + dur
            grow = len(new) - (body + size - j)
            b[j:body + size] = new
            if not seg_unknown:
                b[i + 4:i + 4 + sn] = _size(seg_size + grow)
            return bytes(b)
        j = body + size
    return data


def browser():
    for c in (os.environ.get("MH_BROWSER", ""),
              r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe", r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
              r"C:\Program Files\Google\Chrome\Application\chrome.exe", r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
              shutil.which("msedge") or "", shutil.which("google-chrome") or "", shutil.which("chromium") or ""):
        if c and Path(c).exists():
            return c
    sys.exit("No Edge or Chrome found. Set MH_BROWSER to the browser's .exe.")


def free_port():
    s = socket.socket(); s.bind(("127.0.0.1", 0)); p = s.getsockname()[1]; s.close(); return p


class CDP:
    def __init__(self, ws):
        self.ws, self.n, self.waiting, self.events = ws, 0, {}, []
        self.frames = []
        self.task = asyncio.create_task(self.pump())

    async def pump(self):
        try:
            await self._pump()
        except websockets.exceptions.ConnectionClosed:
            pass

    async def _pump(self):
        async for raw in self.ws:
            m = json.loads(raw)
            if "id" in m and m["id"] in self.waiting:
                self.waiting.pop(m["id"]).set_result(m)
            elif m.get("method") == "Page.screencastFrame":
                p = m["params"]
                self.frames.append((p["metadata"].get("timestamp", time.time()), p["data"]))
                asyncio.create_task(self.send("Page.screencastFrameAck", sessionId=p["sessionId"]))
            elif m.get("method"):
                self.events.append(m["method"])

    async def send(self, method, **params):
        self.n += 1
        fut = asyncio.get_running_loop().create_future()
        self.waiting[self.n] = fut
        await self.ws.send(json.dumps({"id": self.n, "method": method, "params": params}))
        m = await asyncio.wait_for(fut, 300)
        if "error" in m:
            raise RuntimeError(f"{method}: {m['error'].get('message')}")
        return m.get("result", {})

    async def js(self, expr, await_promise=False):
        r = await self.send("Runtime.evaluate", expression=expr, returnByValue=True, awaitPromise=await_promise)
        if r.get("exceptionDetails"):
            raise RuntimeError("page error: " + json.dumps(r["exceptionDetails"].get("exception", {}).get("description", r["exceptionDetails"].get("text")))[:400])
        return r.get("result", {}).get("value")


KEYS = {"Enter": (13, "\r"), "Tab": (9, "\t"), "Escape": (27, ""), "ArrowDown": (40, ""), "ArrowUp": (38, ""), "Backspace": (8, "")}


async def run_steps(cdp, steps, live):
    """live=False is the rehearsal: same navigation and actions, fast, checking every selector."""
    speed = 1.0 if live else 0.15

    async def pause(s):
        await asyncio.sleep(s * speed)

    async def goto(url):
        await cdp.send("Page.navigate", url=url)
        for _ in range(100):
            await asyncio.sleep(0.1)
            if await cdp.js("document.readyState") == "complete":
                break
        await cdp.js(CURSOR_JS)
        await pause(1.0)

    async def point(sel):
        for _ in range(30):                      # the element may appear after a render
            xy = await cdp.js(f"window.__demo.rect({json.dumps(sel)})")
            if xy:
                return xy
            await asyncio.sleep(0.1)
        seen = await cdp.js("window.__demo.visible()") or []
        raise LookupError(f'"{sel}" not found. Visible controls:\n  ' + "\n  ".join(seen))

    async def click(sel):
        x, y = await point(sel)
        await asyncio.sleep(0.25 * speed)        # let scrollIntoView settle
        x, y = await point(sel)
        await cdp.js(f"window.__demo.move({x},{y})")
        await pause(0.75)
        await cdp.js(f"window.__demo.ring({x},{y})")
        for t in ("mousePressed", "mouseReleased"):
            await cdp.send("Input.dispatchMouseEvent", type=t, x=x, y=y, button="left", clickCount=1)
        await pause(0.6)

    for i, st in enumerate(steps, 1):
        try:
            if "go" in st:
                await goto(st["go"])
            elif "say" in st:
                await cdp.js(f"window.__demo.say({json.dumps(st['say'])})")
                await pause(0.4 + 0.045 * len(st["say"]))     # time to read it
            elif "click" in st:
                await click(st["click"])
            elif "type" in st:
                if st.get("into"):
                    await click(st["into"])
                for ch in st["type"]:
                    await cdp.send("Input.insertText", text=ch)
                    await asyncio.sleep(0.07 * speed)
                await pause(0.5)
            elif "key" in st:
                code, text = KEYS.get(st["key"], (0, ""))
                base = dict(key=st["key"], code=st["key"], windowsVirtualKeyCode=code, nativeVirtualKeyCode=code)
                await cdp.send("Input.dispatchKeyEvent", type="keyDown", text=text, **base)
                await cdp.send("Input.dispatchKeyEvent", type="keyUp", **base)
                await pause(0.6)
            elif "scroll" in st:
                await point(st["scroll"])
                await pause(0.8)
            elif "wait" in st:
                await pause(float(st["wait"]))
            elif "js" in st:
                await cdp.js(st["js"])
            else:
                raise ValueError("unknown step " + json.dumps(st))
        except Exception as e:
            raise RuntimeError(f"step {i} {json.dumps(st)}: {e}") from None
        if not live:
            print(f"REHEARSAL OK  step {i}: {json.dumps(st)[:80]}")


async def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    if len(args) != 2:
        sys.exit(__doc__)
    steps = json.loads(Path(args[0]).read_text(encoding="utf-8"))
    out = Path(args[1])
    w, h = 1280, 800
    if "--size" in sys.argv:
        w, h = map(int, sys.argv[sys.argv.index("--size") + 1].lower().split("x"))
    port, prof = free_port(), tempfile.mkdtemp(prefix="demo-rec-")
    cmd = [browser(), f"--remote-debugging-port={port}", f"--user-data-dir={prof}", f"--window-size={w},{h}",
           "--no-first-run", "--no-default-browser-check", "--disable-extensions", "--hide-scrollbars",
           "--allow-file-access-from-files", "--autoplay-policy=no-user-gesture-required", "about:blank"]
    if "--show" not in sys.argv:
        cmd.insert(1, "--headless=new")
    proc = subprocess.Popen(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        for _ in range(100):
            try:
                tabs = json.load(urllib.request.urlopen(f"http://127.0.0.1:{port}/json", timeout=1))
                page = next(t for t in tabs if t.get("type") == "page")
                break
            except Exception:
                time.sleep(0.15)
        else:
            sys.exit("The browser didn't start.")
        async with websockets.connect(page["webSocketDebuggerUrl"], max_size=None) as ws:
            cdp = CDP(ws)
            await cdp.send("Page.enable")
            await cdp.send("Runtime.enable")
            await cdp.send("Emulation.setDeviceMetricsOverride", width=w, height=h, deviceScaleFactor=1, mobile=False)
            await cdp.send("Page.addScriptToEvaluateOnNewDocument", source=CURSOR_JS)

            try:                                                   # 1. rehearse
                await run_steps(cdp, steps, live=False)
            except RuntimeError as e:
                print("REHEARSAL FAIL", e, file=sys.stderr)
                sys.exit(2)

            await cdp.send("Page.navigate", url="about:blank")     # 2. record
            await asyncio.sleep(0.5)
            await cdp.send("Page.startScreencast", format="jpeg", quality=85, maxWidth=w, maxHeight=h, everyNthFrame=1)
            await run_steps(cdp, steps, live=True)
            await asyncio.sleep(0.8)
            await cdp.send("Page.stopScreencast")
            frames = [f for f in cdp.frames]
            # about:blank frames before the first page are dropped
            while len(frames) > 2 and len(frames[0][1]) < 3000:
                frames.pop(0)
            if len(frames) < 2:
                sys.exit("No frames were captured.")
            secs = frames[-1][0] - frames[0][0]
            print(f"captured {len(frames)} frames over {secs:.1f}s; encoding (takes about as long as the video)...")

            await cdp.send("Page.navigate", url="about:blank")     # 3. encode in the browser
            await asyncio.sleep(0.3)
            await cdp.js("window.__frames=[]")
            for i in range(0, len(frames), 40):
                await cdp.js("window.__frames.push(..." + json.dumps([[t, d] for t, d in frames[i:i + 40]]) + ")")
            b64 = await cdp.js(f"({ENCODE_JS})(30)", await_promise=True)
            out.parent.mkdir(parents=True, exist_ok=True)
            out.write_bytes(add_duration(base64.b64decode(b64), (secs + 1.2) * 1000))
            print(f"wrote {out} ({out.stat().st_size // 1024} KB, {secs:.1f}s)")
            cdp.task.cancel()
    finally:
        proc.terminate()
        try:
            proc.wait(5)
        except Exception:
            proc.kill()
        shutil.rmtree(prof, ignore_errors=True)


if __name__ == "__main__":
    asyncio.run(main())

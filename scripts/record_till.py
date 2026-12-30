"""Record a silent walkthrough of the Oolio One web till, one take, with a yellow dot on each tap.

Needs the recorder Chrome open with --remote-debugging-port=9333 and the DEMO till unlocked.
  python record_till.py look [shot.jpg] [tap ...]     do the taps, then screenshot (for learning a flow)
  python record_till.py record steps.json out.webm    record the steps; stills go beside steps.json in %TEMP%

A tap is the visible text of a button, "@x,y" in screenshot pixels, "pick:Option text" for a
dropdown, "type:20" to type into the box just tapped, or "hold:@x,y" (or "hold:Text") to press and hold.
steps.json: [{"tap": "...", "say": "dub line", "expect": "text to wait for", "hold": 3}]
Loading time spent waiting for "expect" is cut from the video. A tap is never retried: it could pay twice.
"""
import asyncio
import base64
import json
import sys
import tempfile
import time
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / ".claude" / "skills" / "ui-demo"))
import websockets
from record_demo import CDP, ENCODE_JS, add_duration

API = "http://127.0.0.1:9333/json"

DOT = """(() => {
  if (document.getElementById('__tap')) return;
  const d = document.createElement('div'); d.id = '__tap';
  d.style.cssText = 'position:fixed;width:44px;height:44px;margin:-22px 0 0 -22px;border-radius:50%;background:rgba(255,193,7,.55);border:3px solid #ffc107;pointer-events:none;z-index:2147483647;opacity:0;transform:scale(.5);transition:opacity .2s,transform .2s';
  document.documentElement.append(d);
  window.__tapAt = (x, y) => { d.style.left = x+'px'; d.style.top = y+'px'; d.style.opacity = '1'; d.style.transform = 'scale(1)';
    setTimeout(() => { d.style.opacity = '0'; d.style.transform = 'scale(.5)'; }, 750); };
})()"""

# Innermost, on-screen, uncovered element whose text is exactly the label. Last match wins (dialogs come last).
FIND = """(t => { const norm = s => (s || '').replace(/[\\uE000-\\uF8FF]/g, '').replace(/\\s+/g, ' ').trim().toLowerCase(); const hits = [];
  for (const e of document.querySelectorAll('body *')) {
    if (norm(e.innerText) !== norm(t) || [...e.children].some(c => norm(c.innerText) === norm(t))) continue;
    const b = e.getBoundingClientRect(); if (!b.width || !b.height) continue;
    const x = b.left + b.width / 2, y = b.top + b.height / 2, top = document.elementFromPoint(x, y);
    if (top && (e.contains(top) || top.contains(e))) hits.push([x, y]);
  }
  return hits.pop() || null; })"""

# Choose a dropdown option by its text; returns the dropdown's centre.
PICK = """(t => { const is = o => o.text.trim().toLowerCase() === t.toLowerCase();
  const s = [...document.querySelectorAll('select')].reverse().find(s => [...s.options].some(is)); if (!s) return null;
  Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, [...s.options].find(is).value);
  for (const n of ['input', 'change']) s.dispatchEvent(new Event(n, { bubbles: true }));
  const b = s.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; })"""

FOCUSED = "(b => [b.left + b.width / 2, b.top + b.height / 2])(document.activeElement.getBoundingClientRect())"


def till_tab():
    tabs = json.load(urllib.request.urlopen(API))
    return next(t for t in tabs if t["type"] == "page" and "pos.oolio" in t["url"])


async def point(cdp, tap):
    if tap.startswith("@"):
        ratio = await cdp.js("devicePixelRatio")
        x, y = tap[1:].split(",")
        return float(x) / ratio, float(y) / ratio
    for _ in range(20):
        found = await cdp.js(f"{FIND}({json.dumps(tap)})")
        if found:
            return found
        await asyncio.sleep(0.5)
    sys.exit(f"stopped: {tap!r} is not on screen")


async def press(cdp, x, y, seconds=0):
    for kind in ("mousePressed", "mouseReleased"):
        await cdp.send("Input.dispatchMouseEvent", type=kind, x=x, y=y, button="left", clickCount=1)
        if kind == "mousePressed":
            await asyncio.sleep(seconds)


async def act(cdp, tap, dot=False):
    """Do one tap, dropdown pick or typing step; with dot, show the viewer where."""
    kind, _, value = tap.partition(":")
    if kind == "pick":
        at = await cdp.js(f"{PICK}({json.dumps(value)})")
        if not at:
            sys.exit(f"stopped: no dropdown has {value!r}")
    elif kind == "type":
        at = await cdp.js(FOCUSED)
    else:
        at = await point(cdp, value if kind == "hold" else tap)
    if dot:
        await cdp.js(f"window.__tapAt({at[0]},{at[1]})")
        await asyncio.sleep(0.6)
    if kind == "type":
        for ch in value:
            await cdp.send("Input.insertText", text=ch)
            await asyncio.sleep(0.15)
    elif kind == "hold":
        await press(cdp, *at, seconds=1.5)
    elif kind != "pick":
        await press(cdp, *at)


async def jpeg(cdp):
    return (await cdp.send("Page.captureScreenshot", format="jpeg", quality=88))["data"]


async def look(out, taps):
    async with websockets.connect(till_tab()["webSocketDebuggerUrl"], max_size=None) as ws:
        cdp = CDP(ws)
        await cdp.send("Page.bringToFront")  # a covered window stops repainting
        for tap in taps:
            await act(cdp, tap)
            await asyncio.sleep(2.5)
        Path(out).write_bytes(base64.b64decode(await jpeg(cdp)))
        cdp.task.cancel()


async def record(steps_file, out):
    steps = json.loads(Path(steps_file).read_text(encoding="utf-8"))
    stills_dir = Path(tempfile.gettempdir()) / "till-stills" / out.stem
    stills_dir.mkdir(parents=True, exist_ok=True)
    frames, stills, log = [], [], []
    waiting, skipped = [False], [0.0]
    async with websockets.connect(till_tab()["webSocketDebuggerUrl"], max_size=None) as ws:
        cdp = CDP(ws)
        await cdp.send("Page.enable")
        await cdp.send("Page.bringToFront")
        await cdp.js(DOT)
        stop = asyncio.Event()

        async def grab():
            while not stop.is_set():
                if waiting[0]:
                    await asyncio.sleep(0.1)
                    continue
                at = time.time()
                data = await jpeg(cdp)
                if not frames or data != frames[-1][1]:
                    frames.append((at - skipped[0], data))
                await asyncio.sleep(max(0, 0.125 - (time.time() - at)))

        grabber = asyncio.create_task(grab())
        t0 = time.time()
        now = lambda: time.time() - t0 - skipped[0]
        await asyncio.sleep(3)
        for step in steps:
            log.append((now(), step["tap"], step.get("say", "")))
            await act(cdp, step["tap"], dot=True)
            if step.get("expect"):
                await asyncio.sleep(0.6)
                waiting[0], began = True, time.time()
                check = f"document.body.innerText.toLowerCase().includes({json.dumps(step['expect'].lower())})"
                for _ in range(120):
                    if await cdp.js(check):
                        break
                    await asyncio.sleep(0.25)
                else:
                    sys.exit(f"stopped: {step['expect']!r} never appeared after {step['tap']!r}")
                await asyncio.sleep(1.2)
                skipped[0] += max(0, time.time() - began - 0.8)
                waiting[0] = False
            await asyncio.sleep(step.get("hold", 2.5))
            stills.append(await jpeg(cdp))
        stop.set()
        await grabber
        end = now()
        cdp.task.cancel()

    for i, still in enumerate(stills, 1):
        (stills_dir / f"{i:02d}.jpg").write_bytes(base64.b64decode(still))
    frames.append((frames[0][0] + end, frames[-1][1]))  # keep the closing pause

    blank = json.load(urllib.request.urlopen(urllib.request.Request(API + "/new?about:blank", method="PUT")))
    async with websockets.connect(blank["webSocketDebuggerUrl"], max_size=None) as ws:
        cdp = CDP(ws)
        await cdp.send("Page.bringToFront")
        await cdp.js("window.__frames=[]")
        for i in range(0, len(frames), 20):
            await cdp.js("window.__frames.push(..." + json.dumps([[t, d] for t, d in frames[i:i + 20]]) + ")")
        video = await cdp.js(f"({ENCODE_JS})(30)", await_promise=True)
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_bytes(add_duration(base64.b64decode(video), (end + 1.2) * 1000))
        cdp.task.cancel()
    urllib.request.urlopen(API + "/close/" + blank["id"])
    print(f"{out.name}: {out.stat().st_size // 1024} KB, {end:.0f}s, stills in {stills_dir}")
    for t, tap, say in log:
        print(f"| {int(t) // 60}:{int(t) % 60:02d} | {tap} | {say} |")


if __name__ == "__main__":
    if sys.argv[1] == "look":
        asyncio.run(look(sys.argv[2] if len(sys.argv) > 2 else "shot.jpg", sys.argv[3:]))
    else:
        asyncio.run(record(sys.argv[2], Path(sys.argv[3]).resolve()))

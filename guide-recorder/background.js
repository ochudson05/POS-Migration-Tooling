import { db } from './db.js';

// Recording state lives in session storage so it survives the service worker going to sleep.
let st = null;
async function load() {
  if (!st) st = (await chrome.storage.session.get('st')).st || { rec: false };
  return st;
}
async function persist() {
  await chrome.storage.session.set({ st });
  chrome.action.setBadgeText({ text: st.rec ? (st.paused ? '||' : String(st.count)) : '' });
  chrome.action.setBadgeBackgroundColor({ color: st.paused ? '#777' : '#e11d2e' });
}

// Chrome allows about two screenshots a second, so they go one at a time with a gap.
let chain = Promise.resolve(), last = 0;
const sleep = ms => new Promise(r => setTimeout(r, ms));
function capture(windowId) {
  const run = async () => {
    const wait = 520 - (Date.now() - last);
    if (wait > 0) await sleep(wait);
    let url;
    try { url = await chrome.tabs.captureVisibleTab(windowId, { format: 'png' }); }
    catch { await sleep(600); url = await chrome.tabs.captureVisibleTab(windowId, { format: 'png' }); }
    last = Date.now();
    return (await fetch(url)).blob();
  };
  const p = chain.then(run);
  chain = p.catch(() => {});
  return p;
}

async function inject(tabId) {
  try { await chrome.scripting.executeScript({ target: { tabId }, files: ['wording.js', 'content.js'] }); } catch { /* chrome:// pages, web store, etc. */ }
}
const elapsed = () => Math.max(0, (Date.now() - st.startedAt - st.pausedMs - (st.paused ? Date.now() - st.pauseAt : 0)) / 1000);

async function addStep(data) {
  const step = { id: crypto.randomUUID(), guideId: st.guideId, order: Date.now() + Math.random(), t: elapsed(), ...data };
  await db.put('steps', step);
  st.count++;
  st.lastStepId = step.id;
  await persist();
  return step;
}

async function ensureOffscreen() {
  if (await chrome.offscreen.hasDocument()) return;
  await chrome.offscreen.createDocument({ url: 'offscreen.html', reasons: ['USER_MEDIA'], justification: 'Record a video of the tab while a guide is recorded' });
}

async function start({ tabId, title, video, settings }) {
  await load();
  if (st.rec) return { ok: false, error: 'Already recording' };
  // all-sites access is asked for once, from the popup's Start button (Chrome needs it to take screenshots)
  if (!(await chrome.permissions.contains({ origins: ['<all_urls>'] })))
    return { ok: false, error: 'Guide Recorder needs permission to take screenshots. Press Start recording and choose Allow.' };
  if (video && !chrome.tabCapture) return { ok: false, error: 'Video permission was not given. Untick the video box or press Start again and choose Allow.' };
  const tab = await chrome.tabs.get(tabId);
  if (!/^(https?|file):/.test(tab.url || '')) return { ok: false, error: 'Chrome does not allow recording on this page. Open the website you want to record first.' };
  let streamId = null;
  if (video) {
    try { streamId = await chrome.tabCapture.getMediaStreamId({ targetTabId: tab.id }); }
    catch (e) { return { ok: false, error: 'Could not start the video: ' + e.message }; }
  }
  const g = { id: crypto.randomUUID(), title: title || tab.title || 'New guide', intro: '', created: Date.now(), startUrl: tab.url, video: !!streamId,
    // the popup sends its settings; the keyboard shortcut uses the saved defaults
    settings: settings || (await chrome.storage.local.get('defaults')).defaults || null };
  await db.put('guides', g);
  st = { rec: true, paused: false, guideId: g.id, tabId: tab.id, windowId: tab.windowId, count: 0, startedAt: Date.now(), pausedMs: 0, pauseAt: 0, lastStepId: null, recent: [] };
  if (streamId) {
    await ensureOffscreen();
    await chrome.runtime.sendMessage({ target: 'offscreen', type: 'video-start', streamId, guideId: g.id });
    st.startedAt = Date.now();
  }
  await persist();
  await inject(tab.id);
  let vw = null;
  try { vw = (await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: () => innerWidth }))[0].result; } catch {}
  const img = await capture(tab.windowId);
  await addStep({ img, rect: null, vw, url: tab.url, text: `Go to **${tab.title || tab.url}**` });
  return { ok: true };
}

async function stop() {
  await load();
  if (!st.rec) return { ok: false };
  const gid = st.guideId;
  const g = await db.get('guides', gid);
  if (g && g.video) chrome.runtime.sendMessage({ target: 'offscreen', type: 'video-stop' }).catch(() => {});
  st = { rec: false };
  await persist();
  await chrome.tabs.create({ url: chrome.runtime.getURL('editor.html#' + gid) });
  return { ok: true };
}

async function pause(on) {
  await load();
  if (!st.rec || st.paused === on) return;
  if (on) st.pauseAt = Date.now(); else st.pausedMs += Date.now() - st.pauseAt;
  st.paused = on;
  const g = await db.get('guides', st.guideId);
  if (g && g.video) chrome.runtime.sendMessage({ target: 'offscreen', type: on ? 'video-pause' : 'video-resume' }).catch(() => {});
  await persist();
}

async function onStep(m, sender) {
  await load();
  if (!st.rec || st.paused || !sender.tab || sender.tab.windowId !== st.windowId) return { ok: false };
  const key = m.key + '@' + sender.tab.id + '@' + m.url;
  const data = { rect: m.rect, vw: m.vw, url: m.url, text: m.text };
  if (m.type === 'update') Object.assign(data, { vkind: m.vkind || null, value: m.value ?? null, field: m.field || '', vmode: undefined });
  const recent = st.recent || (st.recent = []);
  const hit = m.type === 'update' && recent.find(r => r[0] === key);
  if (hit) {
    // a field clicked a moment ago (typing is only reported once they leave it, often by clicking the next thing):
    // put the typed text on that field's own step, with a fresh screenshot that shows it
    const step = await db.get('steps', hit[1]);
    if (step) {
      step.img = await capture(st.windowId);
      Object.assign(step, data);
      await db.put('steps', step);
      return { ok: true };
    }
  }
  const img = await capture(st.windowId);
  const step = await addStep({ img, ...data });
  recent.unshift([key, step.id]);
  recent.length = Math.min(recent.length, 8);
  await persist();
  return { ok: true };
}

chrome.runtime.onMessage.addListener((m, sender, reply) => {
  if (m.target === 'offscreen') return;
  const done = p => { p.then(reply, e => reply({ ok: false, error: String(e && e.message || e) })); return true; };
  switch (m.type) {
    case 'status': return done(load());
    case 'start': return done(start(m));
    case 'stop': return done(stop());
    case 'pause': return done(pause(true).then(load));
    case 'resume': return done(pause(false).then(load));
    case 'step': case 'update': return done(onStep(m, sender));
    case 'video-saved': chrome.offscreen?.closeDocument().catch(() => {}); return;
  }
});

chrome.commands.onCommand.addListener(async cmd => {
  await load();
  if (cmd === 'toggle-record') {
    if (st.rec) return stop();
    // first time: the permission prompt has to come from the popup
    if (!(await chrome.permissions.contains({ origins: ['<all_urls>'] }))) { chrome.action.openPopup?.().catch(() => {}); return; }
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab) start({ tabId: tab.id, title: '', video: false });
  } else if (cmd === 'toggle-pause') pause(!st.paused);
});

// page loads and tab switches in the recording window keep being recorded
chrome.tabs.onUpdated.addListener(async (tabId, info) => {
  await load();
  if (st.rec && tabId === st.tabId && info.status === 'complete') inject(tabId);
});
chrome.tabs.onActivated.addListener(async ({ tabId, windowId }) => {
  await load();
  if (st.rec && windowId === st.windowId) { st.tabId = tabId; await persist(); inject(tabId); }
});

import { db } from './db.js';
import { mdToHtml, buildHtml, buildDocx, printHtml, download, fileName } from './export.js';

const $ = s => document.querySelector(s);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const hasChrome = !!(globalThis.chrome && chrome.runtime && chrome.runtime.id);

const W = globalThis.GuideWording;
const GS = globalThis.GuideSettings;
let S = { ...GS.DEFAULTS };   // the open guide's settings
let guide = null, steps = [], video = null, urls = [];

// ---------- settings (per guide) ----------
function applySettings() {
  document.documentElement.style.setProperty('--box', S.color);
  document.documentElement.style.setProperty('--boxw', S.width + 'px');
  setControls(S);
}
const setControls = GS.bind(document, S, (key, value) => askToChange(key, value));

// changing a setting rewrites the whole guide, so ask first
function askToChange(key, value) {
  if (!guide || S[key] === value) return;
  const dlg = $('#confirm');
  const many = key === 'vmode' ? steps.filter(hasValue).length : steps.filter(s => s.img).length;
  $("#cf-what").textContent = `Change “${guide.title}”: ${GS.describe(key, value)}?`;
  $('#cf-detail').textContent = key === 'vmode'
    ? `${many} step${many === 1 ? '' : 's'} with typed text or a list choice will be reworded. Any changes you made by hand to those sentences may be lost. This can't be undone.`
    : `All ${many} picture${many === 1 ? '' : 's'} in this guide will change, in the editor and in every export. There's no undo for this: to go back you'd have to change the setting again.`;
  $('#cf-default').checked = true;
  dlg.returnValue = '';
  dlg.onclose = async () => {
    if (dlg.returnValue !== 'apply') { setControls(S); return; }   // put the control back
    S = { ...S, [key]: value };
    guide.settings = GS.pick(S);
    await db.put('guides', guide);
    if ($('#cf-default').checked) await GS.saveDefaults(S);
    if (key === 'vmode') for (const st of steps) if (hasValue(st) && st.vmode !== S.vmode) { setMode(st, S.vmode); await save(st); }
    applySettings();
    renderSteps();
    toast('Guide updated');
  };
  dlg.showModal();
}

// ---------- typed values: exact / example / general ----------
const hasValue = st => (st.vkind === 'type' || st.vkind === 'choose') && st.value;
// swap just the value part of the wording, so other edits to the sentence are kept
function setMode(st, mode) {
  const old = W.valueText(st, st.vmode || 'exact'), neu = W.valueText(st, mode);
  st.text = st.text && st.text.includes(old) ? st.text.replace(old, neu) : neu;
  st.vmode = mode;
}

// ---------- library ----------
async function renderLibrary() {
  const all = (await db.all('guides')).sort((a, b) => b.created - a.created);
  const list = $('#glist');
  list.innerHTML = all.length ? '' : '<p class="empty">Recorded guides show up here.</p>';
  for (const g of all) {
    const a = document.createElement('a');
    a.href = '#' + g.id;
    a.className = guide && g.id === guide.id ? 'on' : '';
    a.innerHTML = `<span></span><small>${new Date(g.created).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</small>`;
    a.firstChild.textContent = g.title || 'Untitled guide';
    list.appendChild(a);
  }
  return all;
}

async function openGuide() {
  urls.forEach(u => URL.revokeObjectURL(u)); urls = [];
  const all = await db.all('guides');
  const id = location.hash.slice(1);
  guide = all.find(g => g.id === id) || all.sort((a, b) => b.created - a.created)[0] || null;
  await renderLibrary();
  $('#none').hidden = !!guide; $('#guide').hidden = !guide;
  if (!guide) return;
  if (location.hash.slice(1) !== guide.id) history.replaceState(null, '', '#' + guide.id);
  document.title = guide.title + ' · Guide Recorder';
  $('#title').value = guide.title || '';
  $('#intro').value = guide.intro || '';
  // a guide keeps its own settings; older guides take the current defaults once
  if (!guide.settings) { guide.settings = GS.pick(await GS.loadDefaults()); await db.put('guides', guide); }
  S = { ...GS.DEFAULTS, ...guide.settings };
  applySettings();
  steps = await db.steps(guide.id);
  // newly recorded values arrive exact: switch them to the chosen default
  for (const st of steps) if (hasValue(st) && !st.vmode) { setMode(st, S.vmode); await save(st); }
  video = await db.get('videos', guide.id);
  renderVideo();
  renderSteps();
}
window.addEventListener('hashchange', openGuide);

$('#title').onchange = async e => { guide.title = e.target.value.trim() || 'Untitled guide'; await db.put('guides', guide); renderLibrary(); };
$('#intro').onchange = async e => { guide.intro = e.target.value; await db.put('guides', guide); };

// ---------- video ----------
function blobUrl(b) { const u = URL.createObjectURL(b); urls.push(u); return u; }
function renderVideo() {
  const el = $('#video');
  el.hidden = !guide.video;
  if (!guide.video) return;
  if (!video) { el.innerHTML = '<div class="row">The video is still being saved…</div>'; return; }
  const src = blobUrl(video.blob);
  el.innerHTML = `<video controls src="${src}"></video><div class="row"><span>Screen recording · use ▶ on a step to jump to it</span><span style="flex:1"></span><a download="${fileName(guide.title, 'webm')}" href="${src}"><button>Download video</button></a></div>`;
}
// not async: a listener that returns a promise answers messages meant for the background (Start, Pause, status)
if (hasChrome) chrome.runtime.onMessage.addListener(m => {
  if (m.type === 'video-saved' && guide && m.guideId === guide.id)
    db.get('videos', guide.id).then(v => { video = v; renderVideo(); renderSteps(); });
});

// ---------- steps ----------
function htmlToMd(node) {
  let out = '';
  for (const n of node.childNodes) {
    if (n.nodeType === 3) out += n.textContent;
    else if (n.nodeName === 'BR') out += ' ';
    else if (n.nodeName === 'B' || n.nodeName === 'STRONG' || /bold|[6-9]00/.test(n.style && n.style.fontWeight || '')) out += '**' + htmlToMd(n).replace(/\*\*/g, '') + '**';
    else out += (/^(DIV|P)$/.test(n.nodeName) ? ' ' : '') + htmlToMd(n);
  }
  return out;
}
const tidy = s => s.replace(/ /g, ' ').replace(/\*\*(\s*)\*\*/g, '$1').replace(/\s+/g, ' ').trim();

const save = st => db.put('steps', st);

function renderSteps() {
  const box = $('#steps');
  box.innerHTML = '';
  steps.forEach((st, i) => {
    const card = document.createElement('article');
    card.className = 'step';
    card.innerHTML = `<header><span class="n">${i + 1}</span><b>Step ${i + 1}</b>
      ${video && st.t != null ? '<button class="icon" data-a="play" title="Play the video from this step">▶ Video</button>' : ''}
      ${st.img && st.rect ? '<button class="icon" data-a="nobox" title="Take the red box off this picture">Remove box</button>' : ''}
      ${st.img ? '<button class="icon" data-a="noimg" title="Keep the words, drop the picture">Remove picture</button>' : ''}
      <button class="icon" data-a="up" title="Move up" ${i ? '' : 'disabled'}>↑</button>
      <button class="icon" data-a="down" title="Move down" ${i < steps.length - 1 ? '' : 'disabled'}>↓</button>
      <button class="icon" data-a="del" title="Delete this step">Delete</button></header>`;
    if (st.img) {
      const shot = document.createElement('div');
      shot.className = 'shot';
      shot.innerHTML = `<img src="${blobUrl(st.img)}" alt=""><div class="box"><i data-h="nw"></i><i data-h="ne"></i><i data-h="sw"></i><i data-h="se"></i></div>`;
      card.appendChild(shot);
      boxEditor(shot, st);
      const hint = document.createElement('p');
      hint.className = 'hint';
      hint.textContent = 'Drag the box to move it, drag a corner to resize, or drag anywhere on the picture to draw a new one.';
      card.appendChild(hint);
    }
    const text = document.createElement('div');
    text.className = 'text'; text.contentEditable = 'true'; text.spellcheck = true;
    text.innerHTML = mdToHtml(st.text || '');
    text.title = 'Click to edit. Ctrl+B for bold.';
    text.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); text.blur(); } };
    text.onblur = () => { const v = tidy(htmlToMd(text)); if (v !== st.text) { st.text = v; save(st); } };
    card.appendChild(text);
    if (hasValue(st)) {
      const vm = document.createElement('div');
      vm.className = 'vm';
      vm.innerHTML = `<span>${st.vkind === 'choose' ? 'Choice' : 'Typed'} <code></code> shown as</span>` +
        [['exact', 'Exact'], ['example', 'Example'], ['general', 'Hidden']].map(([m, t]) => `<button data-m="${m}" class="${(st.vmode || 'exact') === m ? 'on' : ''}">${t}</button>`).join('');
      vm.querySelector('code').textContent = st.value;
      vm.onclick = async e => {
        const m = e.target.dataset.m;
        if (!m || m === (st.vmode || 'exact')) return;
        setMode(st, m); await save(st); renderSteps();
      };
      card.appendChild(vm);
    }
    if (st.url) { const u = document.createElement('div'); u.className = 'url'; u.textContent = st.url; card.appendChild(u); }
    card.querySelector('header').onclick = e => { const a = e.target.dataset.a; if (a) act(a, i); };
    box.appendChild(card);
    const add = document.createElement('button');
    add.className = 'add'; add.textContent = '+ Add a text step here';
    add.onclick = () => addTextStep(i);
    if (i < steps.length - 1) box.appendChild(add);
  });
}

function boxEditor(shot, st) {
  const el = shot.querySelector('.box');
  const place = () => {
    el.hidden = !st.rect;
    if (!st.rect) return;
    const p = 'calc(var(--boxw) + 3px)';
    el.style.left = `calc(${st.rect.x * 100}% - ${p})`; el.style.top = `calc(${st.rect.y * 100}% - ${p})`;
    el.style.width = `calc(${st.rect.w * 100}% + 2 * ${p})`; el.style.height = `calc(${st.rect.h * 100}% + 2 * ${p})`;
  };
  place();
  shot.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    e.preventDefault();
    const R = shot.getBoundingClientRect();
    const fx = (e.clientX - R.left) / R.width, fy = (e.clientY - R.top) / R.height;
    const before = st.rect ? { ...st.rect } : null;
    const h = e.target.dataset.h;
    const mode = h || (e.target.closest('.box') && st.rect ? 'move' : 'draw');
    shot.setPointerCapture(e.pointerId);
    const move = ev => {
      const dx = (ev.clientX - e.clientX) / R.width, dy = (ev.clientY - e.clientY) / R.height;
      if (mode === 'draw') {
        const x2 = clamp(fx + dx, 0, 1), y2 = clamp(fy + dy, 0, 1);
        st.rect = { x: Math.min(fx, x2), y: Math.min(fy, y2), w: Math.abs(x2 - fx), h: Math.abs(y2 - fy) };
      } else if (mode === 'move') {
        st.rect = { ...before, x: clamp(before.x + dx, 0, 1 - before.w), y: clamp(before.y + dy, 0, 1 - before.h) };
      } else {
        let x1 = before.x, y1 = before.y, x2 = before.x + before.w, y2 = before.y + before.h;
        if (mode.includes('w')) x1 = clamp(x1 + dx, 0, x2 - 0.005);
        if (mode.includes('e')) x2 = clamp(x2 + dx, x1 + 0.005, 1);
        if (mode.includes('n')) y1 = clamp(y1 + dy, 0, y2 - 0.005);
        if (mode.includes('s')) y2 = clamp(y2 + dy, y1 + 0.005, 1);
        st.rect = { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
      }
      place();
    };
    const up = () => {
      shot.removeEventListener('pointermove', move);
      shot.removeEventListener('pointerup', up);
      if (mode === 'draw' && (!st.rect || st.rect.w < 0.006 || st.rect.h < 0.006)) { st.rect = before; place(); return; }
      if (!before && st.rect) renderSteps(); // "Remove box" button appears
      save(st);
    };
    shot.addEventListener('pointermove', move);
    shot.addEventListener('pointerup', up);
  });
}

async function reorder() {
  steps.forEach((s, i) => { s.order = i + 1; });
  for (const s of steps) await save(s);
}

let undoTimer;
function toast(msg, undo) {
  document.querySelector('.toast')?.remove();
  clearTimeout(undoTimer);
  const t = document.createElement('div');
  t.className = 'toast'; t.textContent = msg;
  if (undo) { const b = document.createElement('button'); b.textContent = 'Undo'; b.onclick = () => { t.remove(); undo(); }; t.appendChild(b); }
  document.body.appendChild(t);
  undoTimer = setTimeout(() => t.remove(), 6000);
}

async function act(a, i) {
  const st = steps[i];
  if (a === 'up' || a === 'down') {
    const j = a === 'up' ? i - 1 : i + 1;
    [steps[i], steps[j]] = [steps[j], steps[i]];
    await reorder(); renderSteps();
  } else if (a === 'del') {
    steps.splice(i, 1);
    await db.del('steps', st.id); renderSteps();
    toast(`Step ${i + 1} deleted`, async () => { steps.splice(i, 0, st); await save(st); await reorder(); renderSteps(); });
  } else if (a === 'nobox') {
    const old = st.rect; st.rect = null; await save(st); renderSteps();
    toast('Box removed', async () => { st.rect = old; await save(st); renderSteps(); });
  } else if (a === 'noimg') {
    const old = st.img; st.img = null; await save(st); renderSteps();
    toast('Picture removed', async () => { st.img = old; await save(st); renderSteps(); });
  } else if (a === 'play') {
    const v = document.querySelector('#video video');
    if (v) { v.currentTime = Math.max(0, st.t - 1); v.scrollIntoView({ behavior: 'smooth', block: 'center' }); v.play(); }
  }
}

async function addTextStep(after) {
  const st = { id: crypto.randomUUID(), guideId: guide.id, order: 0, t: null, img: null, rect: null, text: 'Type the next instruction here' };
  steps.splice(after + 1, 0, st);
  await reorder(); renderSteps();
  const el = document.querySelectorAll('.step .text')[after + 1];
  el.focus(); document.getSelection().selectAllChildren(el);
}
$('#addEnd').onclick = () => addTextStep(steps.length - 1);

// ---------- export ----------
async function busy(btn, fn) {
  const label = btn.textContent;
  btn.disabled = true; btn.textContent = 'Making…';
  document.activeElement?.blur?.(); // save any step text still being typed
  try { await fn(); } catch (e) { toast('Export failed: ' + e.message); console.error(e); }
  btn.disabled = false; btn.textContent = label;
}
$('#xhtml').onclick = e => busy(e.target, async () => download(new Blob([await buildHtml(guide, steps, S)], { type: 'text/html' }), fileName(guide.title, 'html')));
$('#xdocx').onclick = e => busy(e.target, async () => download(await buildDocx(guide, steps, S), fileName(guide.title, 'docx')));
$('#xprint').onclick = e => busy(e.target, async () => printHtml(await buildHtml(guide, steps, S)));
$('#xdel').onclick = async () => {
  if (!confirm(`Delete "${guide.title}" and all ${steps.length} steps${guide.video ? ' and its video' : ''}? This can't be undone.`)) return;
  await db.deleteGuide(guide.id);
  history.replaceState(null, '', location.pathname);
  openGuide();
};

openGuide();

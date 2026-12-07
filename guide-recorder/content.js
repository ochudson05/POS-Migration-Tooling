// Injected into the tab being recorded (after wording.js). Each click becomes a step: where the button is and what to call it.
// The background takes the screenshot; this script only reads the page.
(() => {
  // A copy injected earlier may still be here: from this same recording (page re-injected) or from before the
  // extension was reloaded or updated, when it can no longer talk to the extension. Replace it either way.
  if (window.__guideRecorder && window.__guideRecorder.stop) window.__guideRecorder.stop();

  const W = globalThis.GuideWording;
  let stopped = false;
  function stop() {
    stopped = true;
    document.removeEventListener('pointerdown', onPointer, true);
    document.removeEventListener('change', onChange, true);
  }
  window.__guideRecorder = { stop };
  // after a reload/update, chrome.runtime.sendMessage throws "Extension context invalidated" straight away
  // (not as a rejected promise): go quiet instead of throwing on every click
  const send = m => {
    if (stopped) return Promise.resolve(null);
    try {
      if (!chrome.runtime || !chrome.runtime.id) { stop(); return Promise.resolve(null); }
      return chrome.runtime.sendMessage(m).catch(e => { if (/context invalidated/i.test(e && e.message)) stop(); return null; });
    } catch { stop(); return Promise.resolve(null); }
  };
  const CLICKABLE = 'button,a[href],input,select,textarea,label,summary,[role=button],[role=link],[role=tab],[role=menuitem],' +
    '[role=menuitemcheckbox],[role=option],[role=checkbox],[role=radio],[role=switch],[role=combobox],[role=treeitem],[onclick],[contenteditable=""],[contenteditable=true]';
  const ICONISH = 'svg,i,[class*="icon"],[class*="Icon"],[class*="material-symbols"],[class*="mdi"],[class^="fa"],[class*=" fa-"],[class^="bi-"],[class*=" bi-"],[data-icon]';
  // where icon fonts put their ligature words ("arrow_back"), plus decorative hidden text
  const LIGATURE = 'i,svg,[class*="material-icons"],[class*="material-symbols"],[class*="icon-font"],[aria-hidden="true"]';
  const clean = s => String(s || '').replace(/\s+/g, ' ').trim();
  const ids = new WeakMap();
  let next = 1;
  const keyOf = el => ids.get(el) || (ids.set(el, next++), ids.get(el));

  function pick(el) {
    const hit = el.closest && el.closest(CLICKABLE);
    if (hit) return hit;
    // no obvious control: climb to the first small-ish element with text or a picture
    let t = el;
    while (t && t.parentElement && t !== document.body) {
      const r = t.getBoundingClientRect();
      if (r.width > 8 && r.height > 8 && (clean(t.innerText) || t.querySelector?.('img,svg'))) break;
      t = t.parentElement;
    }
    return t || el;
  }

  // the words a person sees on the control, leaving out icon-font ligatures ("arrow_back") and hidden text
  function textOf(el) {
    if (!el) return '';
    const out = [];
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const p = n.parentElement;
      if (!p || p.closest('script,style,noscript,[hidden]')) continue;
      const ic = p.closest(LIGATURE);
      if (ic && ic !== el && el.contains(ic)) continue;
      const cs = getComputedStyle(p);
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      out.push(n.textContent);
    }
    return clean(out.join(' '));
  }

  // what an icon-only control shows: icon-font ligature, icon class (fa-trash, mdi-pencil, bi-x), <use href="#icon-back">, data-icon
  function iconName(el) {
    const nodes = [el, ...el.querySelectorAll(ICONISH + ',use')].slice(0, 12);
    for (const n of nodes) {
      const lig = /material|ligature/.test(n.getAttribute('class') || '') ? clean(n.textContent) : '';
      if (lig && W.ICONS[lig.toLowerCase()]) return W.ICONS[lig.toLowerCase()];
      if (lig) return W.humanize(lig);
      const names = [n.getAttribute('data-icon'), n.getAttribute('data-lucide'), n.getAttribute('data-feather'),
        (n.getAttribute('href') || n.getAttribute('xlink:href') || '').split('#')[1]];
      const cls = String(n.getAttribute('class') || '').split(/\s+/);
      for (const c of cls) {
        const m = c.match(/^(?:fa[srlbd]?-|fa-solid-|icon-|icons?-|mdi-|bi-|glyphicon-|ti-|la-|ion-|ri-|feather-|lucide-|ph-|tabler-|bx-|bxs-|i-)(.+)$/i);
        if (m && !/^(solid|regular|light|brands|lg|sm|xs|[0-9]x|fw|spin|fill|outline|line)$/i.test(m[1])) names.push(m[1]);
      }
      for (const raw of names) {
        if (!raw) continue;
        const k = raw.toLowerCase().replace(/^icon[-_]/, '').replace(/[-_](fill|outline|line|alt|o)$/, '');
        const hit = W.ICONS[k] || W.ICONS[raw.toLowerCase()];
        if (hit) return hit;
        const h = W.humanize(k.includes('-') || k.includes('_') ? k : k + '-icon');
        if (h) return h;
      }
    }
    return '';
  }

  function nearbyLabel(el) {
    const wrap = el.closest('label');
    if (wrap) return textOf(wrap);
    const p = el.previousElementSibling;
    if (p && !p.matches('input,select,textarea,button') && clean(p.innerText).length < 50) return p.innerText;
    // a label in the surrounding group, but only if the group holds just this one field
    // and the label isn't tied to a different field (otherwise "Price" would borrow "Product name")
    for (const box of [el.parentElement, el.parentElement && el.parentElement.parentElement]) {
      if (!box || box === document.body || box.querySelectorAll('input:not([type=hidden]),select,textarea').length !== 1) continue;
      const lab = box.querySelector('label,legend,.label');
      if (lab && !(lab.htmlFor && lab.htmlFor !== el.id) && !lab.querySelector('input,select,textarea')) return textOf(lab);
    }
    return '';
  }

  // first name that turns into plain words wins
  function labelOf(el) {
    const tag = el.tagName, isField = /^(INPUT|TEXTAREA|SELECT)$/.test(tag);
    const tries = [() => el.getAttribute('aria-label')];
    if (el.getAttribute('aria-labelledby'))
      tries.push(() => el.getAttribute('aria-labelledby').split(/\s+/).map(id => textOf(document.getElementById(id))).join(' '));
    if (el.labels && el.labels.length) tries.push(() => textOf(el.labels[0]));
    if (tag === 'INPUT' && /^(button|submit|reset)$/i.test(el.type)) tries.push(() => el.value);
    if (isField) tries.push(() => el.placeholder, () => nearbyLabel(el));
    if (!isField) tries.push(() => textOf(el));
    tries.push(() => el.title, () => el.alt, () => el.querySelector?.('img[alt]')?.alt, () => el.querySelector?.('[title]')?.title,
      () => el.querySelector?.('svg title')?.textContent, () => iconName(el));
    if (isField) tries.push(() => el.name, () => el.id);
    tries.push(() => el.getAttribute('data-testid'), () => el.getAttribute('data-test'), () => el.getAttribute('data-cy'), () => el.getAttribute('name'));
    for (const t of tries) {
      let h = '';
      try { h = W.humanize(t()); } catch {}
      if (h) return W.shorten(h);
    }
    return '';
  }

  function kindOf(el) {
    const role = (el.getAttribute('role') || '').toLowerCase(), tag = el.tagName, type = (el.type || '').toLowerCase();
    if ((tag === 'INPUT' && type === 'radio') || role === 'radio') return 'radio';
    if ((tag === 'INPUT' && type === 'checkbox') || role === 'checkbox' || role === 'switch' || role === 'menuitemcheckbox') return 'check';
    if (tag === 'SELECT' || role === 'combobox') return 'select';
    if (tag === 'TEXTAREA' || el.isContentEditable || (tag === 'INPUT' && !/^(button|submit|reset|image|file|range|color)$/.test(type))) return 'field';
    if (role === 'tab') return 'tab';
    if (role === 'menuitem' || role === 'option' || role === 'treeitem') return 'option';
    if (tag === 'INPUT' && type === 'file') return 'file';
    if (tag === 'A' || role === 'link') return 'link';
    return 'button';
  }

  function phrase(kind, label, el, rect) {
    const L = `**${label}**`;
    // nothing to call it: say where it is instead
    const at = W.where(rect);
    const thing = kind === 'link' ? 'link' : (el.querySelector('svg,img,i') && !clean(el.innerText)) ? 'icon' : 'button';
    switch (kind) {
      case 'check': {
        // read before the click lands, so this is the state it is about to leave
        const on = el.checked ?? (el.getAttribute('aria-checked') === 'true');
        return label ? `${on ? 'Untick' : 'Tick'} ${L}` : `${on ? 'Untick' : 'Tick'} the box ${at}`;
      }
      case 'radio': return label ? `Select ${L}` : `Select the option ${at}`;
      case 'select': return label ? `Open the ${L} list` : `Open the list ${at}`;
      case 'field': return label ? `Click the ${L} field` : `Click the box ${at}`;
      case 'tab': return label ? `Open the ${L} tab` : `Open the tab ${at}`;
      case 'option': return label ? `Select ${L}` : 'Select the option';
      case 'file': return label ? `Click ${L} and choose the file` : `Click the upload button ${at} and choose the file`;
      default: return label ? `Click ${L}` : `Click the ${thing} ${at}`;
    }
  }

  function rectOf(el, x, y) {
    let r = el.getBoundingClientRect();
    const vw = innerWidth, vh = innerHeight;
    // a whole-page element or nothing visible: box the spot that was clicked instead
    if (r.width < 2 || r.height < 2 || (r.width > vw * 0.9 && r.height > vh * 0.6)) r = { left: x - 40, top: y - 20, width: 80, height: 40 };
    const left = Math.max(0, r.left), top = Math.max(0, r.top);
    const right = Math.min(vw, r.left + r.width), bottom = Math.min(vh, r.top + r.height);
    return { x: left / vw, y: top / vh, w: Math.max(0, right - left) / vw, h: Math.max(0, bottom - top) / vh };
  }

  function flash(el) {
    const r = el.getBoundingClientRect();
    const d = document.createElement('div');
    d.style.cssText = `position:fixed;left:${r.left - 4}px;top:${r.top - 4}px;width:${r.width + 8}px;height:${r.height + 8}px;` +
      'border:3px solid #e11d2e;border-radius:6px;pointer-events:none;z-index:2147483647;transition:opacity .4s;opacity:1';
    document.documentElement.appendChild(d);
    setTimeout(() => { d.style.opacity = '0'; }, 250);
    setTimeout(() => d.remove(), 700);
  }

  function onPointer(e) {
    if (!e.isTrusted || e.button !== 0) return;
    const el = pick(e.target);
    if (!el || el === document.documentElement) return;
    const kind = kindOf(el), label = labelOf(el), rect = rectOf(el, e.clientX, e.clientY);
    send({ type: 'step', key: keyOf(el), kind, label, text: phrase(kind, label, el, rect), rect, vw: innerWidth, url: location.href, title: document.title })
      .then(r => { if (r && r.ok) flash(el); });
  }
  document.addEventListener('pointerdown', onPointer, true);

  // typing into a field or choosing from a list: update the click step (or add one if they tabbed in)
  function onChange(e) {
    if (!e.isTrusted) return;
    const el = e.target;
    const kind = kindOf(el);
    if (kind !== 'field' && kind !== 'select') return;
    const label = labelOf(el), rect = rectOf(el, 0, 0);
    const base = { type: 'update', key: keyOf(el), kind, label, field: label, rect, vw: innerWidth, url: location.href, title: document.title };
    if (el.tagName === 'SELECT') {
      const value = clean(el.selectedOptions && el.selectedOptions[0] ? el.selectedOptions[0].text : el.value);
      return send({ ...base, vkind: 'choose', value, text: W.valueText({ vkind: 'choose', value, field: label }, 'exact') });
    }
    if ((el.type || '').toLowerCase() === 'password') // never record what was typed into a password field
      return send({ ...base, vkind: null, value: null, text: label ? `Enter the password in the **${label}** field` : 'Enter the password' });
    const value = clean(el.isContentEditable ? el.innerText : el.value);
    if (!value) return send({ ...base, vkind: null, value: null, text: label ? `Clear the **${label}** field` : 'Clear the box' });
    send({ ...base, vkind: 'type', value, text: W.valueText({ vkind: 'type', value, field: label }, 'exact') });
  }
  document.addEventListener('change', onChange, true);
})();

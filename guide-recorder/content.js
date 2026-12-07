// Injected into the tab being recorded. Each click becomes a step: where the button is and what to call it.
// The background takes the screenshot; this script only reads the page.
(() => {
  if (window.__guideRecorder) return;
  window.__guideRecorder = true;

  const send = m => chrome.runtime.sendMessage(m).catch(() => null);
  const CLICKABLE = 'button,a[href],input,select,textarea,label,summary,[role=button],[role=link],[role=tab],[role=menuitem],' +
    '[role=menuitemcheckbox],[role=option],[role=checkbox],[role=radio],[role=switch],[role=combobox],[role=treeitem],[onclick],[contenteditable=""],[contenteditable=true]';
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

  function nearbyLabel(el) {
    const wrap = el.closest('label');
    if (wrap) return wrap.innerText;
    let p = el.previousElementSibling;
    if (p && clean(p.innerText).length < 50) return p.innerText;
    const box = el.parentElement && el.parentElement.parentElement;
    const lab = box && box.querySelector('label,legend,.label');
    return lab ? lab.innerText : '';
  }

  function labelOf(el) {
    const tag = el.tagName;
    let s = el.getAttribute('aria-label');
    if (!s && el.getAttribute('aria-labelledby'))
      s = el.getAttribute('aria-labelledby').split(/\s+/).map(id => document.getElementById(id)?.innerText || '').join(' ');
    if (!s && el.labels && el.labels.length) s = el.labels[0].innerText;
    if (!s && tag === 'INPUT' && /^(button|submit|reset)$/i.test(el.type)) s = el.value;
    if (!s && /^(INPUT|TEXTAREA|SELECT)$/.test(tag)) s = el.placeholder || nearbyLabel(el) || el.name;
    if (!s) s = el.innerText;
    if (s && !/[\p{L}\p{N}]/u.test(s)) s = '';   // icon glyphs like ⚙ or ✕: use the tooltip instead
    if (!s) s = el.title || el.alt || el.querySelector?.('img[alt]')?.alt || el.querySelector?.('[title]')?.title || el.querySelector?.('svg title')?.textContent;
    s = clean(s).replace(/[:*]+$/, '');
    if (s.length > 60) s = s.slice(0, 57).replace(/\s\S*$/, '') + '…';
    return s;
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
    return 'button';
  }

  function phrase(kind, label, el) {
    const L = label ? `**${label}**` : '';
    switch (kind) {
      case 'check': {
        // read before the click lands, so this is the state it is about to leave
        const on = el.checked ?? (el.getAttribute('aria-checked') === 'true');
        return label ? `${on ? 'Untick' : 'Tick'} ${L}` : (on ? 'Untick the box' : 'Tick the box');
      }
      case 'radio': return label ? `Select ${L}` : 'Select the option';
      case 'select': return label ? `Open the ${L} list` : 'Open the list';
      case 'field': return label ? `Click the ${L} field` : 'Click the field';
      case 'tab': return label ? `Open the ${L} tab` : 'Open the tab';
      case 'option': return label ? `Select ${L}` : 'Select the option';
      case 'file': return label ? `Click ${L} and choose the file` : 'Click to choose the file';
      default: return label ? `Click ${L}` : 'Click here';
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

  document.addEventListener('pointerdown', e => {
    if (!e.isTrusted || e.button !== 0) return;
    const el = pick(e.target);
    if (!el || el === document.documentElement) return;
    const kind = kindOf(el), label = labelOf(el);
    send({ type: 'step', key: keyOf(el), kind, label, text: phrase(kind, label, el),
      rect: rectOf(el, e.clientX, e.clientY), vw: innerWidth, url: location.href, title: document.title })
      .then(r => { if (r && r.ok) flash(el); });
  }, true);

  // typing into a field or choosing from a list: update the click step (or add one if they tabbed in)
  document.addEventListener('change', e => {
    if (!e.isTrusted) return;
    const el = e.target;
    const kind = kindOf(el);
    if (kind !== 'field' && kind !== 'select') return;
    const label = labelOf(el), L = label ? `the **${label}**` : 'the';
    let text;
    if (el.tagName === 'SELECT') {
      const opt = clean(el.selectedOptions && el.selectedOptions[0] ? el.selectedOptions[0].text : el.value);
      text = `Choose **${opt}** from ${L} list`;
    } else if ((el.type || '').toLowerCase() === 'password') {
      text = `Enter the password in ${L} field`; // never record what was typed into a password field
    } else {
      let v = clean(el.isContentEditable ? el.innerText : el.value);
      if (v.length > 60) v = v.slice(0, 57) + '…';
      text = v ? `Click ${L} field and type **${v}**` : `Clear ${L} field`;
    }
    send({ type: 'update', key: keyOf(el), kind, label, text, rect: rectOf(el, 0, 0), vw: innerWidth, url: location.href, title: document.title });
  }, true);
})();

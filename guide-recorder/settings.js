// Guide settings: box look, zoom, numbers and how typed values are worded.
// Each guide keeps its own copy (guide.settings). The popup and editor share the defaults for new guides.
globalThis.GuideSettings = (() => {
  const DEFAULTS = { color: '#e11d2e', width: 4, crop: false, numbers: false, vmode: 'exact' };
  const WIDTHS = { 2: 'Thin', 3: 'Medium', 4: 'Thick', 6: 'Extra thick' };
  const VMODES = { exact: 'Exact', example: 'Example', general: 'Hidden' };
  const hasStore = !!(globalThis.chrome && chrome.storage && chrome.storage.local);

  async function loadDefaults() {
    let d = null;
    if (hasStore) d = (await chrome.storage.local.get('defaults')).defaults;
    if (!d) { try { d = JSON.parse(localStorage.getItem('gr-settings') || 'null'); } catch {} }
    return { ...DEFAULTS, ...(d || {}) };
  }
  async function saveDefaults(s) {
    const d = pick(s);
    if (hasStore) await chrome.storage.local.set({ defaults: d });
    localStorage.setItem('gr-settings', JSON.stringify(d));
  }
  const pick = s => Object.fromEntries(Object.keys(DEFAULTS).map(k => [k, s[k] ?? DEFAULTS[k]]));

  // how a setting reads to a person, for the "change this guide?" question
  function describe(key, v) {
    switch (key) {
      case 'color': return `box colour ${String(v).toUpperCase()}`;
      case 'width': return `${(WIDTHS[v] || v).toLowerCase()} box`;
      case 'crop': return v ? 'zoom in on the box' : 'show the whole page';
      case 'numbers': return v ? 'step numbers on the box' : 'no step numbers on the box';
      case 'vmode': return { exact: 'show typed values exactly', example: 'show typed values as examples', general: 'hide typed values' }[v];
    }
    return key;
  }

  // the settings controls, filled from s; onChange(key, value) when one changes
  function bind(root, s, onChange) {
    const q = id => root.querySelector('#' + id);
    const set = x => { q('color').value = x.color; q('width').value = String(x.width); q('crop').checked = !!x.crop; q('numbers').checked = !!x.numbers; q('vmode').value = x.vmode; };
    set(s);
    q('color').onchange = e => onChange('color', e.target.value);
    q('width').onchange = e => onChange('width', +e.target.value);
    q('crop').onchange = e => onChange('crop', e.target.checked);
    q('numbers').onchange = e => onChange('numbers', e.target.checked);
    q('vmode').onchange = e => onChange('vmode', e.target.value);
    return set;
  }

  return { DEFAULTS, WIDTHS, VMODES, loadDefaults, saveDefaults, pick, describe, bind };
})();

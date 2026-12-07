const $ = id => document.getElementById(id);
// the background may not answer (just reloaded, or starting up): treat that as "not recording"
const ask = m => chrome.runtime.sendMessage(m).catch(() => null);

function show(st) {
  st = st || { rec: false };
  $('idle').hidden = !!st.rec;
  $('rec').hidden = !st.rec;
  if (st.rec) {
    $('count').textContent = st.count;
    $('status').firstChild.textContent = st.paused ? 'Paused · ' : 'Recording · ';
    $('pause').textContent = st.paused ? 'Resume' : 'Pause';
  }
}
function fail(msg) { $('err').textContent = msg; $('err').hidden = !msg; }

$('title').value = localStorage.getItem('lastTitle') || '';
$('video').checked = localStorage.getItem('video') === '1';

// settings for the guide about to be recorded; remembered as the default for next time
const GS = globalThis.GuideSettings;
let settings = { ...GS.DEFAULTS };
const setControls = GS.bind(document, settings, (k, v) => { settings[k] = v; GS.saveDefaults(settings); });
GS.loadDefaults().then(d => { settings = d; setControls(d); });

$('start').onclick = async () => {
  fail('');
  const video = $('video').checked;
  // ask before anything else, while Chrome still counts this as the click (it remembers the answer)
  let allowed = false;
  try { allowed = await chrome.permissions.request({ origins: ['<all_urls>'], permissions: video ? ['tabCapture', 'offscreen'] : [] }); } catch (e) { return fail(e.message); }
  if (!allowed) return fail('Guide Recorder can only record if you choose Allow. It needs this to take a screenshot of the page each time you click. Everything stays on this computer.');
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  localStorage.setItem('video', video ? '1' : '0');
  const r = await ask({ type: 'start', tabId: tab.id, title: $('title').value.trim(), video, settings: GS.pick(settings) });
  if (!r || !r.ok) return fail((r && r.error) || 'Could not start recording.');
  localStorage.removeItem('lastTitle');
  window.close();
};
$('title').oninput = () => localStorage.setItem('lastTitle', $('title').value);
$('pause').onclick = async () => {
  const st = (await ask({ type: 'status' })) || {};
  show(await ask({ type: st.paused ? 'resume' : 'pause' }));
};
$('stop').onclick = async () => { await ask({ type: 'stop' }); window.close(); };
$('library').onclick = () => { chrome.tabs.create({ url: chrome.runtime.getURL('editor.html') }); window.close(); };

// show the shortcuts as they are actually set (Chrome leaves one blank if another extension already uses it)
chrome.commands?.getAll().then(cmds => {
  const k = n => (cmds.find(c => c.name === n) || {}).shortcut;
  const rec = k('toggle-record'), pau = k('toggle-pause');
  $('keys').textContent = rec || pau
    ? 'Shortcuts: ' + [rec && rec + ' start/stop', pau && pau + ' pause'].filter(Boolean).join(', ') + '.'
    : 'Set keyboard shortcuts at chrome://extensions/shortcuts.';
}).catch(() => {});
ask({ type: 'status' }).then(show);
setInterval(() => ask({ type: 'status' }).then(show), 1000);

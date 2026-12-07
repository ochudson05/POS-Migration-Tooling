import { db } from './db.js';

// Records the tab as a video while a guide is being recorded (only when "Also record a video" is ticked).
let rec = null, chunks = [], guideId = null, stream = null;

async function start(m) {
  guideId = m.guideId;
  stream = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: { mandatory: { chromeMediaSource: 'tab', chromeMediaSourceId: m.streamId } }
  });
  const mimeType = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find(t => MediaRecorder.isTypeSupported(t));
  rec = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
  chunks = [];
  rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
  rec.onstop = async () => {
    stream.getTracks().forEach(t => t.stop());
    await db.put('videos', { guideId, blob: new Blob(chunks, { type: 'video/webm' }) });
    chrome.runtime.sendMessage({ type: 'video-saved', guideId });
  };
  rec.start(1000);
}

chrome.runtime.onMessage.addListener((m, _s, reply) => {
  if (m.target !== 'offscreen') return;
  if (m.type === 'video-start') { start(m).then(() => reply({ ok: true }), e => reply({ ok: false, error: e.message })); return true; }
  if (!rec) return;
  if (m.type === 'video-pause' && rec.state === 'recording') rec.pause();
  if (m.type === 'video-resume' && rec.state === 'paused') rec.resume();
  if (m.type === 'video-stop' && rec.state !== 'inactive') rec.stop();
});

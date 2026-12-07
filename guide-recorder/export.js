// Turns a guide into finished images (red box drawn in) and exports: HTML page, Word .docx, print/PDF.
// No libraries: the .docx is written by hand (a small zip writer + Word XML), so it works offline.

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const mdToHtml = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// The screenshot with the box drawn on, cropped round the box when settings.crop is on.
export async function bake(step, n, s) {
  const bmp = await createImageBitmap(step.img);
  const W = bmp.width, H = bmp.height;
  let sx = 0, sy = 0, sw = W, sh = H;
  const r = step.rect && step.rect.w > 0 && { x: step.rect.x * W, y: step.rect.y * H, w: step.rect.w * W, h: step.rect.h * H };
  if (s.crop && r) {
    sw = Math.min(W, Math.max(r.w * 3, W * 0.5));
    sh = Math.min(H, Math.max(r.h * 3, sw * 0.5));
    sx = clamp(r.x + r.w / 2 - sw / 2, 0, W - sw);
    sy = clamp(r.y + r.h / 2 - sh / 2, 0, H - sh);
  }
  const scale = Math.min(1, 1600 / sw);
  const c = document.createElement('canvas');
  c.width = Math.round(sw * scale); c.height = Math.round(sh * scale);
  const x = c.getContext('2d');
  x.imageSmoothingQuality = 'high';
  x.drawImage(bmp, sx, sy, sw, sh, 0, 0, c.width, c.height);
  if (r) {
    const k = (step.vw ? W / step.vw : 1) * scale;   // page pixels -> canvas pixels
    const lw = s.width * k, pad = lw / 2 + 3 * k;
    const bx = (r.x - sx) * scale - pad, by = (r.y - sy) * scale - pad, bw = r.w * scale + pad * 2, bh = r.h * scale + pad * 2;
    x.strokeStyle = s.color; x.lineWidth = lw;
    x.beginPath(); x.roundRect(bx, by, bw, bh, 6 * k); x.stroke();
    if (s.numbers && n) {
      const rad = 12 * k, cx = clamp(bx, rad, c.width - rad), cy = clamp(by, rad, c.height - rad);
      x.fillStyle = s.color; x.beginPath(); x.arc(cx, cy, rad, 0, Math.PI * 2); x.fill();
      x.fillStyle = '#fff'; x.font = `bold ${Math.round(13 * k)}px system-ui, sans-serif`;
      x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(String(n), cx, cy + k);
    }
  }
  bmp.close();
  return c;
}
const toBlob = c => new Promise(r => c.toBlob(r, 'image/png'));
const toDataUrl = c => c.toDataURL('image/png');

export function fileName(title, ext) {
  return (String(title || 'guide').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim() || 'guide') + '.' + ext;
}
export function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}

// ---------- HTML ----------
export async function buildHtml(guide, steps, s) {
  let n = 0, body = '';
  for (const st of steps) {
    n++;
    const img = st.img ? `<img src="${toDataUrl(await bake(st, n, s))}" alt="Step ${n}">` : '';
    body += `<section class="step"><h2><span>${n}</span>Step ${n}</h2>${img}<p>${mdToHtml(st.text)}</p></section>\n`;
  }
  const accent = esc(s.color);
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(guide.title)}</title><style>
body{font:16px/1.55 system-ui,-apple-system,Segoe UI,sans-serif;color:#1d1d1f;background:#f6f6f7;margin:0}
main{max-width:900px;margin:0 auto;padding:40px 24px 80px}
h1{font-size:30px;margin:0 0 8px}.intro{font-size:17px;color:#444;white-space:pre-wrap;margin:0 0 28px}
.step{background:#fff;border:1px solid #e4e4e7;border-radius:12px;padding:20px 22px;margin:0 0 20px;break-inside:avoid}
.step h2{font-size:15px;text-transform:uppercase;letter-spacing:.04em;color:#666;margin:0 0 12px;display:flex;align-items:center;gap:10px}
.step h2 span{width:28px;height:28px;border-radius:50%;background:${accent};color:#fff;display:grid;place-items:center;font-size:14px;letter-spacing:0}
.step img{display:block;max-width:100%;border:1px solid #e4e4e7;border-radius:8px}
.step p{font-size:18px;margin:14px 0 0}.step p b{color:#000}
@media print{body{background:#fff}main{padding:0}.step{border:0;padding:0 0 18px;border-bottom:1px solid #ddd;border-radius:0}}
</style></head><body><main><h1>${esc(guide.title)}</h1>${guide.intro ? `<p class="intro">${mdToHtml(guide.intro)}</p>` : ''}
${body}</main></body></html>`;
}

export function printHtml(html) {
  const f = document.createElement('iframe');
  f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
  document.body.appendChild(f);
  f.onload = () => { setTimeout(() => { f.contentWindow.focus(); f.contentWindow.print(); setTimeout(() => f.remove(), 60000); }, 300); };
  f.srcdoc = html;
}

// ---------- Word (.docx) ----------
const crcTable = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(b) { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = crcTable[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }

export function zip(files, type) {
  const enc = new TextEncoder(), parts = [], central = [];
  let off = 0;
  for (const f of files) {
    const name = enc.encode(f.name), d = typeof f.data === 'string' ? enc.encode(f.data) : f.data, crc = crc32(d);
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(12, 0x21, true);
    h.setUint32(14, crc, true); h.setUint32(18, d.length, true); h.setUint32(22, d.length, true); h.setUint16(26, name.length, true);
    parts.push(new Uint8Array(h.buffer), name, d);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(14, 0x21, true);
    c.setUint32(16, crc, true); c.setUint32(20, d.length, true); c.setUint32(24, d.length, true); c.setUint16(28, name.length, true); c.setUint32(42, off, true);
    central.push(new Uint8Array(c.buffer), name);
    off += 30 + name.length + d.length;
  }
  const size = central.reduce((a, b) => a + b.length, 0);
  const e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, size, true); e.setUint32(16, off, true);
  return new Blob([...parts, ...central, new Uint8Array(e.buffer)], { type });
}

const xesc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
const run = (t, rpr = '') => `<w:r>${rpr ? `<w:rPr>${rpr}</w:rPr>` : ''}<w:t xml:space="preserve">${xesc(t)}</w:t></w:r>`;
const mdRuns = (s, base = '') => String(s || '').split(/(\*\*.+?\*\*)/).filter(Boolean)
  .map(p => /^\*\*.+\*\*$/.test(p) ? run(p.slice(2, -2), '<w:b/>' + base) : run(p, base)).join('');
const para = (runs, ppr = '') => `<w:p>${ppr ? `<w:pPr>${ppr}</w:pPr>` : ''}${runs}</w:p>`;

function picture(i, cx, cy) {
  return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${i}" name="Picture ${i}"/>` +
    `<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${i}" name="image${i}.png"/><pic:cNvPicPr/></pic:nvPicPr>` +
    `<pic:blipFill><a:blip r:embed="rImg${i}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>` +
    `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
}

export async function buildDocx(guide, steps, s) {
  const files = [], rels = [];
  const EMU = 914400, maxW = 6.5 * EMU;
  const color = (s.color || '#e11d2e').replace('#', '');
  let body = para(run(guide.title, '<w:b/><w:sz w:val="40"/>'), '<w:spacing w:after="120"/>');
  if (guide.intro) for (const line of guide.intro.split('\n')) body += para(mdRuns(line, '<w:sz w:val="24"/>'), '<w:spacing w:after="80"/>');
  let n = 0;
  for (const st of steps) {
    n++;
    body += para(run(`Step ${n}`, `<w:b/><w:color w:val="${color}"/><w:sz w:val="28"/>`), '<w:keepNext/><w:spacing w:before="360" w:after="100"/>');
    if (st.img) {
      const c = await bake(st, n, s);
      files.push({ name: `word/media/image${n}.png`, data: new Uint8Array(await (await toBlob(c)).arrayBuffer()) });
      rels.push(`<Relationship Id="rImg${n}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image${n}.png"/>`);
      const cx = Math.round(Math.min(maxW, c.width / 96 * EMU)), cy = Math.round(cx * c.height / c.width);
      body += para(picture(n, cx, cy), '<w:keepNext/><w:spacing w:after="100"/>');
    }
    body += para(mdRuns(st.text, '<w:sz w:val="26"/>'), '<w:spacing w:after="120"/>');
  }
  const doc = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr></w:body></w:document>`;
  files.unshift(
    { name: '[Content_Types].xml', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>` },
    { name: '_rels/.rels', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>` },
    { name: 'word/document.xml', data: doc },
    { name: 'word/_rels/document.xml.rels', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels.join('')}</Relationships>` }
  );
  return zip(files, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
}

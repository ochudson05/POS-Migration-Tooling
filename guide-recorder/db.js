// One IndexedDB database shared by every part of the extension (background, popup, editor, offscreen video recorder).
// guides: {id, title, intro, created, startUrl, video}
// steps:  {id, guideId, order, t, img (Blob|null), rect {x,y,w,h as 0-1 fractions of the screenshot}|null, vw, text, url}
// videos: {guideId, blob}
let dbp;
function open() {
  return dbp || (dbp = new Promise((res, rej) => {
    const r = indexedDB.open('guide-recorder', 1);
    r.onupgradeneeded = () => {
      const d = r.result;
      d.createObjectStore('guides', { keyPath: 'id' });
      d.createObjectStore('steps', { keyPath: 'id' }).createIndex('guideId', 'guideId');
      d.createObjectStore('videos', { keyPath: 'guideId' });
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  }));
}
async function tx(store, mode, fn) {
  const d = await open();
  return new Promise((res, rej) => {
    const t = d.transaction(store, mode);
    const req = fn(t.objectStore(store));
    t.oncomplete = () => res(req && 'result' in req ? req.result : undefined);
    t.onerror = () => rej(t.error);
    t.onabort = () => rej(t.error);
  });
}
export const db = {
  put: (store, v) => tx(store, 'readwrite', s => s.put(v)),
  get: (store, k) => tx(store, 'readonly', s => s.get(k)),
  del: (store, k) => tx(store, 'readwrite', s => s.delete(k)),
  all: store => tx(store, 'readonly', s => s.getAll()),
  async steps(guideId) {
    const list = await tx('steps', 'readonly', s => s.index('guideId').getAll(guideId));
    return list.sort((a, b) => a.order - b.order);
  },
  async deleteGuide(guideId) {
    for (const s of await this.steps(guideId)) await this.del('steps', s.id);
    await this.del('videos', guideId);
    await this.del('guides', guideId);
  }
};

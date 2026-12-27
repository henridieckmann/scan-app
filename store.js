/* Speicher auf dem Gerät (IndexedDB). Jede Aufnahme wird sofort in einem Rutsch gesichert. */
(function (g) {
  'use strict';
  let dbp;
  const open = () => dbp || (dbp = new Promise((ok, no) => {
    const r = indexedDB.open('scan', 1);
    r.onupgradeneeded = () => {
      const d = r.result;
      d.createObjectStore('docs', { keyPath: 'id' });
      d.createObjectStore('shots', { keyPath: 'id' }).createIndex('doc', 'doc');
      d.createObjectStore('pages', { keyPath: 'id' }).createIndex('doc', 'doc');
      d.createObjectStore('blobs');
    };
    r.onsuccess = () => { r.result.onclose = () => { dbp = null; }; ok(r.result); };
    r.onerror = () => { dbp = null; no(r.error); };
  }));
  const req = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const ALL = ['docs', 'shots', 'pages', 'blobs'];
  /* fn bekommt die Stores und darf nur synchron Aufträge stellen oder auf req() warten */
  async function tx(fn) {
    const t = (await open()).transaction(ALL, 'readwrite'), s = {};
    ALL.forEach(n => { s[n] = t.objectStore(n); });
    const done = new Promise((ok, no) => { t.oncomplete = ok; t.onerror = t.onabort = () => no(t.error || new Error('Speichern abgebrochen')); });
    done.catch(() => {});
    const v = await fn(s); await done; return v;
  }
  const get = async (store, key) => req((await open()).transaction(store).objectStore(store).get(key));
  const all = async (store, doc) => { const s = (await open()).transaction(store).objectStore(store); return req(doc ? s.index('doc').getAll(doc) : s.getAll()); };
  g.Store = { tx, req, get, all };
})(self);

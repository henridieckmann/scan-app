/* Texterkennung auf dem Gerät. Arbeitet offene Seiten nacheinander im Hintergrund ab. */
(function (g) {
  'use strict';
  const base = new URL('vendor/', location.href).href;
  const queue = [], busy = new Set(); let runners = 0, limit = 2, onDone = () => {}, avg = 0, problem = '';
  const make = async () => {
    const w = await Tesseract.createWorker('deu', 1, { workerPath: base + 'worker.min.js', corePath: base.slice(0, -1), langPath: base.slice(0, -1), workerBlobURL: false, cacheMethod: 'none', gzip: true, errorHandler: () => {} });
    await w.setParameters({ tessedit_pageseg_mode: '3', user_defined_dpi: '300' });
    return w;
  };
  const flat = blocks => (blocks || []).flatMap(b => b.paragraphs.flatMap(p => p.lines)).map(l => ({
    b: [l.bbox.x0, l.bbox.y0, l.bbox.x1, l.bbox.y1], y: [l.baseline.y0, l.baseline.y1],
    w: l.words.filter(w => w.text.trim() && w.confidence > 15).map(w => [w.text, w.bbox.x0, w.bbox.x1, Math.round(w.confidence)])
  })).filter(l => l.w.length);

  async function run() {
    runners++; let w = null, used = 0;
    try {
      while (queue.length && runners <= limit) {
        const id = queue.shift(); busy.add(id);
        try {
          const jpg = await Store.get('blobs', 'p:' + id);
          if (!jpg) continue;
          if (!w || used >= 50) { if (w) await w.terminate(); w = null; w = await make(); used = 0; }
          const t0 = performance.now();
          const r = await w.recognize(new Blob([jpg], { type: 'image/jpeg' }), {}, { blocks: true, text: false });
          used++; const lines = flat(r.data.blocks), words = lines.flatMap(l => l.w);
          const conf = words.length ? words.reduce((a, x) => a + x[3], 0) / words.length : 100;
          const t = (performance.now() - t0) / 1000; avg = avg ? avg * 0.8 + t * 0.2 : t; problem = '';
          const rec = await Store.tx(async s => {
            const p = await Store.req(s.pages.get(id)); if (!p) return null;
            /* Seite wurde inzwischen neu zugeschnitten: Ergebnis verwerfen und neu einreihen */
            const now = await Store.req(s.blobs.get('p:' + id));
            if (!now || now.byteLength !== jpg.byteLength) { queue.push(id); return null; }
            p.ocr = 1; p.conf = conf; p.words = words.length; s.pages.put(p); s.blobs.put(lines, 't:' + id); return p;
          });
          if (rec) onDone(rec);
        } catch (e) {
          problem = String(e && e.message || e); console.error('OCR', problem);
          if (w) { try { await w.terminate(); } catch (_) {} w = null; }
          const rec = await Store.tx(async s => {
            const p = await Store.req(s.pages.get(id)); if (!p) return null;
            p.tries = (p.tries || 0) + 1; if (p.tries >= 3) p.ocr = 2; s.pages.put(p); return p;
          }).catch(() => null);
          if (rec) { if (rec.ocr === 2) onDone(rec); else queue.push(id); }
          await new Promise(r => setTimeout(r, 400));
        } finally { busy.delete(id); }
      }
    } finally { if (w) w.terminate(); runners--; if (queue.length && runners < limit) run(); }
  }
  g.Ocr = {
    add(ids, first) {
      if (first) { const s = new Set(ids); for (let i = queue.length; i--;) if (s.has(queue[i])) queue.splice(i, 1); }
      const fresh = ids.filter(id => !busy.has(id) && !queue.includes(id)); first ? queue.unshift(...fresh) : queue.push(...fresh);
      while (runners < Math.min(limit, queue.length)) run(); },
    setLimit(n) { limit = n; while (runners < Math.min(limit, queue.length)) run(); },
    drop(ids) { const s = new Set(ids); for (let i = queue.length; i--;) if (s.has(queue[i])) queue.splice(i, 1); },
    get left() { return queue.length + busy.size; },
    get eta() { return avg ? Math.ceil((queue.length + busy.size) * avg / Math.max(1, limit)) : 0; },
    etaFor(n) { return avg ? Math.ceil(n * avg / Math.max(1, limit)) : 0; },
    get problem() { return problem; },
    set onDone(f) { onDone = f; }
  };
})(self);

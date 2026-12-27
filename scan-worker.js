/* Verarbeitet Aufnahmen im Hintergrund, damit die Kamera flüssig bleibt. */
importScripts('image.js');
const cv = new OffscreenCanvas(8, 8), cx = cv.getContext('2d', { willReadFrequently: true });
const sm = new OffscreenCanvas(8, 8), sx = sm.getContext('2d', { willReadFrequently: true });
const FULL = [[0, 0], [1, 0], [1, 1], [0, 1]];
let lastSig = null;

async function jpeg(img, scale, q) {
  const c = new OffscreenCanvas(img.w, img.h), id = new ImageData(img.w, img.h), u = new Uint32Array(id.data.buffer);
  for (let i = 0; i < u.length; i++) u[i] = 0xff000000 | img.d[i] * 0x010101;
  c.getContext('2d').putImageData(id, 0, 0);
  let t = c;
  if (scale) {
    t = new OffscreenCanvas(scale, Math.round(img.h * scale / img.w)); const x = t.getContext('2d');
    x.imageSmoothingQuality = 'high'; x.drawImage(c, 0, 0, t.width, t.height); c.width = c.height = 1;
  }
  const buf = await (await t.convertToBlob({ type: 'image/jpeg', quality: q })).arrayBuffer();
  t.width = t.height = 1;
  return buf;
}

self.onmessage = async e => {
  const j = e.data;
  try {
    const src = j.bitmap || await createImageBitmap(new Blob([j.orig], { type: 'image/jpeg' }));
    const w = src.width, h = src.height;
    cv.width = w; cv.height = h; cx.drawImage(src, 0, 0);
    const k = 360 / Math.max(w, h);
    sm.width = Math.round(w * k); sm.height = Math.round(h * k); sx.imageSmoothingQuality = 'high'; sx.drawImage(src, 0, 0, sm.width, sm.height);
    src.close();
    const orig = j.bitmap ? await (await cv.convertToBlob({ type: 'image/jpeg', quality: 0.85 })).arrayBuffer() : null;

    const px = cx.getImageData(0, 0, w, h).data; let quad = j.quad, found = true;
    if (!quad) {
      quad = Img.detect(sx.getImageData(0, 0, sm.width, sm.height).data, sm.width, sm.height, { single: !j.double, hint: j.hint }); found = !!quad;
      quad = quad ? Img.pad(Img.refine(px, w, h, quad), 0.002) : FULL;
    }
    let rot = j.rot, double = j.double, cut = null, raw;
    const flat = deg => Img.warp(px, w, h, [0, 1, 2, 3].map(i => quad[(i + 4 - deg / 90) % 4]), 4200);
    const W = Math.hypot((quad[1][0] - quad[0][0]) * w, (quad[1][1] - quad[0][1]) * h), H = Math.hypot((quad[3][0] - quad[0][0]) * w, (quad[3][1] - quad[0][1]) * h);
    if (rot == null) {
      /* Hochkant im Bild: nur dann eine quer liegende Doppelseite, wenn wirklich ein Buchfalz zu sehen ist */
      rot = double && H > W ? j.sideRot : 0; raw = flat(rot);
      if (rot && !j.force) { const up = flat(0); if (Img.upright(up) > 1.15 || !Img.gutter(raw).sure) { double = false; rot = 0; raw = up; } }
    } else raw = flat(rot);
    cv.width = cv.height = 8;
    let parts; if (double) cut = j.cut || Img.gutter(raw).cut;
    const good = Img.enhance(raw); raw = null;
    if (double) { const x = Math.round(good.w * cut); parts = [Img.crop(good, 0, x), Img.crop(good, x, good.w)]; } else parts = [good];
    const pages = [], sigs = [];
    for (const p of parts) {
      Img.cleanBlobs(p); Img.cleanBorder(p);
      sigs.push(Img.signature(p));
      pages.push({ w: p.w, h: p.h, sharp: Img.sharpness(p), jpg: await jpeg(p, 0, 0.78), thumb: await jpeg(p, 220, 0.7) });
    }
    let same = 0;
    if (j.bitmap) {
      if (lastSig && lastSig.doc === j.doc && lastSig.s.length === sigs.length) same = Math.max(...sigs.map((x, i) => Img.similarity(x, lastSig.s[i])));
      lastSig = { doc: j.doc, s: sigs };
    }
    self.postMessage({ id: j.id, ok: true, orig, quad, cut, rot, double, found, same, w, h, pages }, [orig, ...pages.flatMap(p => [p.jpg, p.thumb])].filter(Boolean));
  } catch (err) {
    self.postMessage({ id: j.id, ok: false, error: String(err && err.message || err) });
  }
};

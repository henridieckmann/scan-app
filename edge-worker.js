/* Sucht den Buchrand im laufenden Kamerabild, damit Vorschau und Knöpfe flüssig bleiben. */
importScripts('image.js');
self.onmessage = e => {
  const j = e.data; let q = null;
  try { q = Img.detect(new Uint8ClampedArray(j.px), j.w, j.h, { single: j.single, hint: j.hint }); } catch (err) { console.error(err); }
  self.postMessage({ no: j.no, q: q && q.map(p => p.slice()), score: q ? q.score : 0 });
};

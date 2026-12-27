/* Baut die PDF Seite für Seite: Bild plus unsichtbarer Text darüber. */
(function (g) {
  'use strict';
  const EXTRA = { '€': 128, '‚': 130, 'ƒ': 131, '„': 132, '…': 133, '†': 134, '‡': 135, '‰': 137, 'Š': 138, '‹': 139, 'Œ': 140, 'Ž': 142, '‘': 145, '’': 146, '“': 147, '”': 148, '•': 149, '–': 150, '—': 151, '™': 153, 'š': 154, '›': 155, 'œ': 156, 'ž': 158, 'Ÿ': 159 };
  const clean = t => t.normalize('NFC').replace(/ﬁ/g, 'fi').replace(/ﬂ/g, 'fl').replace(/ﬀ/g, 'ff').replace(/ſ/g, 's');
  function hex(t) {
    let o = '';
    for (const ch of t) { const c = EXTRA[ch] || ch.codePointAt(0); if ((c >= 32 && c < 127) || (c >= 128 && c < 256)) o += c.toString(16).padStart(2, '0'); }
    return o;
  }
  const enc = new TextEncoder();
  let mc = null;
  function widthOf(t) {
    if (!mc) { mc = document.createElement('canvas').getContext('2d'); mc.font = '100px Helvetica, Arial, sans-serif'; }
    return mc.measureText(t).width / 100;
  }
  async function deflate(bytes) {
    if (typeof CompressionStream === 'undefined') return null;
    return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
  }
  function textLayer(lines, k, H) {
    let o = 'BT 3 Tr\n'; const f = n => n.toFixed(2);
    for (const l of lines) {
      const size = Math.max(3, Math.min(60, (l.b[3] - l.b[1]) * k * 0.8)), dx = l.b[2] - l.b[0] || 1;
      o += `/F1 ${f(size)} Tf\n`;
      l.w.forEach((w, i) => {
        const t = clean(w[0]), h = hex(t); if (!h) return;
        const next = l.w[i + 1], base = l.y[0] + (l.y[1] - l.y[0]) * (w[1] - l.b[0]) / dx;
        /* Wortbreite samt Leerzeichen bis zum nächsten Wort, damit Markieren und Kopieren sauber laufen */
        const target = ((next && next[1] > w[1] ? next[1] : w[2]) - w[1]) * k, nat = widthOf(next ? t + ' ' : t) * size;
        o += `${f(Math.max(10, Math.min(400, 100 * target / (nat || 1))))} Tz 1 0 0 1 ${f(w[1] * k)} ${f(H - base * k)} Tm <${h}${next ? '20' : ''}> Tj\n`;
      });
    }
    return o + 'ET\n';
  }

  /* count: Seitenzahl, get(i) -> {jpg:ArrayBuffer, w, h, lines|null, wide} */
  async function build(title, count, get, onProgress) {
    const parts = [], off = []; let pos = 0;
    const put = x => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); pos += b.byteLength; };
    const obj = (n, body, stream) => { off[n] = pos; put(`${n} 0 obj\n${body}\n`); if (stream) { put('stream\n'); put(stream); put('\nendstream\n'); } put('endobj\n'); };
    put('%PDF-1.5\n'); put(new Uint8Array([37, 226, 227, 207, 211, 10]));
    const kids = [];
    for (let i = 0; i < count; i++) {
      const p = await get(i), n = 5 + i * 3, W = p.wide ? 595 : 420, k = W / p.w, H = p.h * k;
      let c = enc.encode(`q ${W} 0 0 ${H.toFixed(2)} 0 0 cm /I Do Q\n` + (p.lines && p.lines.length ? textLayer(p.lines, k, H) : ''));
      const z = await deflate(c); if (z) c = z;
      obj(n, `<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${W} ${H.toFixed(2)}]/Contents ${n + 1} 0 R/Resources<</Font<</F1 3 0 R>>/XObject<</I ${n + 2} 0 R>>>>>>`);
      obj(n + 1, `<</Length ${c.byteLength}${z ? '/Filter/FlateDecode' : ''}>>`, c);
      obj(n + 2, `<</Type/XObject/Subtype/Image/Width ${p.w}/Height ${p.h}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${p.jpg.byteLength}>>`, new Uint8Array(p.jpg));
      kids.push(`${n} 0 R`);
      if (i % 10 === 9) parts.splice(0, parts.length, new Blob(parts)); // Arbeitsspeicher entlasten
      onProgress && onProgress(i + 1);
    }
    obj(1, '<</Type/Catalog/Pages 2 0 R>>');
    obj(2, `<</Type/Pages/Count ${count}/Kids[${kids.join(' ')}]>>`);
    obj(3, '<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding>>');
    const u = 'FEFF' + Array.from({ length: title.length }, (_, i) => title.charCodeAt(i).toString(16).padStart(4, '0')).join('');
    obj(4, `<</Title<${u}>/Producer(Scan)>>`);
    const x = pos, N = 5 + count * 3;
    let t = `xref\n0 ${N}\n0000000000 65535 f \n`;
    for (let i = 1; i < N; i++) t += String(off[i]).padStart(10, '0') + ' 00000 n \n';
    put(t + `trailer\n<</Size ${N}/Root 1 0 R/Info 4 0 R>>\nstartxref\n${x}\n%%EOF\n`);
    return new Blob(parts, { type: 'application/pdf' });
  }
  const plain = lines => lines.map(l => l.w.map(w => clean(w[0])).join(' ')).join('\n');
  g.Pdf = { build, plain };
})(self);

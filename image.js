/* Reine Bildfunktionen ohne DOM. Läuft im Worker, im Hauptthread und in Node (Tests). */
(function (g) {
  'use strict';
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);

  function boxBlur(src, w, h, r) {
    const tmp = new Float32Array(w * h), out = new Float32Array(w * h), n = 2 * r + 1;
    const cl = (v, m) => v < 0 ? 0 : v > m ? m : v;
    for (let y = 0; y < h; y++) {
      let s = 0; const o = y * w;
      for (let x = -r; x <= r; x++) s += src[o + cl(x, w - 1)];
      for (let x = 0; x < w; x++) { tmp[o + x] = s / n; s += src[o + cl(x + r + 1, w - 1)] - src[o + cl(x - r, w - 1)]; }
    }
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let y = -r; y <= r; y++) s += tmp[cl(y, h - 1) * w + x];
      for (let y = 0; y < h; y++) { out[y * w + x] = s / n; s += tmp[cl(y + r + 1, h - 1) * w + x] - tmp[cl(y - r, h - 1) * w + x]; }
    }
    return out;
  }

  function hull(pts) {
    pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const half = list => {
      const s = [];
      for (const p of list) { while (s.length > 1 && cross(s[s.length - 2], s[s.length - 1], p) <= 0) s.pop(); s.push(p); }
      s.pop(); return s;
    };
    return half(pts).concat(half(pts.slice().reverse()));
  }
  function polyArea(p) {
    let a = 0;
    for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; a += p[i][0] * q[1] - q[0] * p[i][1]; }
    return Math.abs(a / 2);
  }
  /* Ecken im Uhrzeigersinn ab oben links */
  function order(q) {
    const c = [0, 0]; q.forEach(p => { c[0] += p[0] / 4; c[1] += p[1] / 4; });
    const s = q.slice().sort((a, b) => Math.atan2(a[1] - c[1], a[0] - c[0]) - Math.atan2(b[1] - c[1], b[0] - c[0]));
    let k = 0;
    s.forEach((p, i) => { if (p[0] + p[1] < s[k][0] + s[k][1]) k = i; });
    return s.slice(k).concat(s.slice(0, k));
  }

  /* Papier suchen: hell und wenig farbig. Ergebnis: 4 Ecken in 0..1 oder null */
  function detect(rgba, w, h) {
    const n = w * h, m = new Float32Array(n);
    for (let i = 0, j = 0; i < n; i++, j += 4) m[i] = Math.min(rgba[j], rgba[j + 1], rgba[j + 2]);
    /* Schrift schließen: lokales Maximum, danach Minimum (Closing) */
    const morph = (src, r, max) => {
      const t = new Float32Array(n), o = new Float32Array(n);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        let v = src[y * w + x];
        for (let k = Math.max(0, x - r); k <= Math.min(w - 1, x + r); k++) { const q = src[y * w + k]; if (max ? q > v : q < v) v = q; }
        t[y * w + x] = v;
      }
      for (let x = 0; x < w; x++) for (let y = 0; y < h; y++) {
        let v = t[y * w + x];
        for (let k = Math.max(0, y - r); k <= Math.min(h - 1, y + r); k++) { const q = t[k * w + x]; if (max ? q > v : q < v) v = q; }
        o[y * w + x] = v;
      }
      return o;
    };
    const f = morph(morph(boxBlur(m, w, h, 1), 3, true), 3, false);
    const hist = new Float64Array(256); let sum = 0;
    for (let i = 0; i < n; i++) { const v = f[i] | 0; hist[v]++; sum += v; }
    let wb = 0, sb = 0, best = -1, lo = 0, hi = 0;
    for (let t = 0; t < 255; t++) {
      wb += hist[t]; sb += t * hist[t];
      if (!wb || wb === n) continue;
      const d = sb / wb - (sum - sb) / (n - wb), v = wb * (n - wb) * d * d;
      if (v > best * 1.000001) { best = v; lo = hi = t; } else if (v >= best * 0.999999) hi = t;
    }
    const thr = (lo + hi) / 2;
    let mb = 0, cb = 0, mf = 0;
    for (let t = 0; t < 256; t++) if (t <= thr) { mb += t * hist[t]; cb += hist[t]; } else mf += t * hist[t];
    if (mf / Math.max(1, n - cb) - mb / Math.max(1, cb) < 28) return null; // kein klarer Kontrast zum Tisch
    const lab = new Int32Array(n), st = new Int32Array(n); let id = 0, bestId = 0, bestA = 0;
    for (let i = 0; i < n; i++) {
      if (lab[i] || f[i] <= thr) continue;
      let sp = 0, a = 0; st[sp++] = i; lab[i] = ++id;
      while (sp) {
        const p = st[--sp], x = p % w; a++;
        if (x > 0 && !lab[p - 1] && f[p - 1] > thr) { lab[p - 1] = id; st[sp++] = p - 1; }
        if (x < w - 1 && !lab[p + 1] && f[p + 1] > thr) { lab[p + 1] = id; st[sp++] = p + 1; }
        if (p >= w && !lab[p - w] && f[p - w] > thr) { lab[p - w] = id; st[sp++] = p - w; }
        if (p < n - w && !lab[p + w] && f[p + w] > thr) { lab[p + w] = id; st[sp++] = p + w; }
      }
      if (a > bestA) { bestA = a; bestId = id; }
    }
    if (bestA < n * 0.18) return null;
    const pts = [];
    for (let y = 0; y < h; y++) {
      let a = -1, b = -1;
      for (let x = 0; x < w; x++) if (lab[y * w + x] === bestId) { if (a < 0) a = x; b = x; }
      if (a >= 0) { pts.push([a, y], [b + 1, y], [a, y + 1], [b + 1, y + 1]); }
    }
    let H = hull(pts);
    const hA = polyArea(H);
    /* Hülle ausdünnen, bis höchstens 48 Punkte übrig sind */
    while (H.length > 48) {
      let k = 0, mA = 1e9;
      for (let i = 0; i < H.length; i++) {
        const a = Math.abs(cross(H[(i + H.length - 1) % H.length], H[i], H[(i + 1) % H.length]));
        if (a < mA) { mA = a; k = i; }
      }
      H.splice(k, 1);
    }
    if (H.length < 4) return null;
    let qA = 0, q = null;
    for (let i = 0; i < H.length; i++) for (let k = i + 2; k < H.length; k++) {
      let a1 = 0, p1 = -1, a2 = 0, p2 = -1;
      for (let j = i + 1; j < k; j++) { const a = Math.abs(cross(H[i], H[j], H[k])); if (a > a1) { a1 = a; p1 = j; } }
      for (let j = k + 1; j < H.length + i; j++) { const a = Math.abs(cross(H[i], H[j % H.length], H[k])); if (a > a2) { a2 = a; p2 = j % H.length; } }
      if (p1 >= 0 && p2 >= 0 && a1 + a2 > qA) { qA = a1 + a2; q = [H[i], H[p1], H[k], H[p2]]; }
    }
    qA /= 2;
    if (!q || qA < n * 0.18 || bestA / hA < 0.72 || qA / hA < 0.82) return null;
    return order(q).map(p => [p[0] / w, p[1] / h]);
  }

  /* Viereck leicht nach außen schieben, damit gewölbte Ränder nicht abgeschnitten werden */
  function pad(q, f) {
    const c = [0, 0]; q.forEach(p => { c[0] += p[0] / 4; c[1] += p[1] / 4; });
    const k = v => Math.min(1, Math.max(0, v));
    return q.map(p => [k(c[0] + (p[0] - c[0]) * (1 + f)), k(c[1] + (p[1] - c[1]) * (1 + f))]);
  }

  function homography(q, W, H) {
    const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q;
    const dx1 = x1 - x2, dx2 = x3 - x2, sx = x0 - x1 + x2 - x3;
    const dy1 = y1 - y2, dy2 = y3 - y2, sy = y0 - y1 + y2 - y3;
    const d = dx1 * dy2 - dx2 * dy1, gg = (sx * dy2 - dx2 * sy) / d, hh = (dx1 * sy - sx * dy1) / d;
    return [(x1 - x0 + gg * x1) / W, (x3 - x0 + hh * x3) / H, x0, (y1 - y0 + gg * y1) / W, (y3 - y0 + hh * y3) / H, y0, gg / W, hh / H];
  }

  /* Entzerren und in Graustufen umwandeln (bilinear) */
  function warp(rgba, w, h, quadNorm, maxSide) {
    const q = quadNorm.map(p => [p[0] * (w - 1), p[1] * (h - 1)]);
    let W = Math.max(dist(q[0], q[1]), dist(q[3], q[2])), H = Math.max(dist(q[0], q[3]), dist(q[1], q[2]));
    const s = Math.min(1, maxSide / Math.max(W, H));
    W = Math.max(16, Math.round(W * s)); H = Math.max(16, Math.round(H * s));
    const m = homography(q, W, H), out = new Uint8Array(W * H);
    const lum = i => rgba[i] * 77 + rgba[i + 1] * 150 + rgba[i + 2] * 29;
    let o = 0;
    for (let y = 0; y < H; y++) {
      const yy = y + 0.5;
      let nx = m[1] * yy + m[2] + m[0] * 0.5, ny = m[4] * yy + m[5] + m[3] * 0.5, nz = m[7] * yy + 1 + m[6] * 0.5;
      for (let x = 0; x < W; x++, nx += m[0], ny += m[3], nz += m[6]) {
        let sx = nx / nz, sy = ny / nz;
        sx = sx < 0 ? 0 : sx > w - 1.001 ? w - 1.001 : sx; sy = sy < 0 ? 0 : sy > h - 1.001 ? h - 1.001 : sy;
        const ix = sx | 0, iy = sy | 0, fx = sx - ix, fy = sy - iy, i = (iy * w + ix) * 4, j = i + w * 4;
        const a = lum(i) * (1 - fx) + lum(i + 4) * fx, b = lum(j) * (1 - fx) + lum(j + 4) * fx;
        out[o++] = (a * (1 - fy) + b * fy) / 256;
      }
    }
    return { d: out, w: W, h: H };
  }

  /* Kontrastreiches Schwarz-Weiß: Papierhelligkeit örtlich schätzen, herausrechnen, Kontrast spreizen */
  function enhance(img) {
    const { d, w, h } = img, B = Math.max(12, Math.round(Math.max(w, h) / 160));
    const bw = Math.ceil(w / B), bh = Math.ceil(h / B); let bg = new Float32Array(bw * bh);
    const hist = new Uint16Array(256);
    for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++) {
      hist.fill(0); let c = 0;
      const x1 = Math.min(w, bx * B + B), y1 = Math.min(h, by * B + B);
      for (let y = by * B; y < y1; y += 2) for (let x = bx * B; x < x1; x += 2) { hist[d[y * w + x]]++; c++; }
      let t = c * 0.15, v = 255; while (v > 0 && (t -= hist[v]) > 0) v--;
      bg[by * bw + bx] = v;
    }
    const dil = new Float32Array(bw * bh), R = 2;
    for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
      const v = [];
      for (let j = Math.max(0, y - R); j <= Math.min(bh - 1, y + R); j++) for (let i = Math.max(0, x - R); i <= Math.min(bw - 1, x + R); i++) v.push(bg[j * bw + i]);
      v.sort((a, b) => a - b); dil[y * bw + x] = v[(v.length * 0.7) | 0];
    }
    const med = Float32Array.from(dil).sort()[(dil.length * 0.6) | 0];
    for (let i = 0; i < dil.length; i++) dil[i] = Math.max(dil[i], med * 0.42, 24);
    bg = boxBlur(dil, bw, bh, 1);
    const lut = new Uint8Array(1025);
    for (let i = 0; i <= 1024; i++) { let t = (i / 800 - 0.40) / (0.86 - 0.40); t = t < 0 ? 0 : t > 1 ? 1 : t; lut[i] = 255 * (t * t * (3 - 2 * t) * 0.6 + t * 0.4); }
    const out = new Uint8Array(w * h), ix = new Int32Array(w), fx = new Float32Array(w);
    for (let x = 0; x < w; x++) { const u = Math.min(bw - 1.001, Math.max(0, (x + 0.5) / B - 0.5)); ix[x] = u | 0; fx[x] = u - ix[x]; }
    const row = new Float32Array(bw + 1);
    for (let y = 0; y < h; y++) {
      const v = Math.min(bh - 1.001, Math.max(0, (y + 0.5) / B - 0.5)), iy = v | 0, fy = v - iy;
      for (let i = 0; i < bw; i++) row[i] = bg[iy * bw + i] * (1 - fy) + bg[Math.min(bh - 1, iy + 1) * bw + i] * fy;
      row[bw] = row[bw - 1];
      for (let x = 0, o = y * w; x < w; x++, o++) {
        const b = row[ix[x]] * (1 - fx[x]) + row[ix[x] + 1] * fx[x], r = d[o] * 800 / b;
        out[o] = lut[r > 1024 ? 1024 : r | 0];
      }
    }
    return { d: out, w, h };
  }

  /* Buchfalz: dunkelste Papierspalte im mittleren Bereich, sonst Mitte */
  function gutter(img) {
    const { d, w, h } = img, N = 200, col = new Float32Array(N);
    for (let c = 0; c < N; c++) {
      const hist = new Uint32Array(256); let n = 0; const x0 = (c * w / N) | 0, x1 = ((c + 1) * w / N) | 0;
      for (let y = (h * 0.12) | 0; y < h * 0.88; y += 5) for (let x = x0; x < x1; x += 2) { hist[d[y * w + x]]++; n++; }
      let t = n * 0.3, v = 255; while (v > 0 && (t -= hist[v]) > 0) v--; col[c] = v;
    }
    let best = 100, bv = 1e9;
    for (let c = 76; c <= 124; c++) {
      const v = (col[c - 1] + col[c] * 2 + col[c + 1]) / 4 + Math.abs(c - 100) * 0.25;
      if (v < bv) { bv = v; best = c; }
    }
    const ref = Array.from(col.slice(50, 150)).sort((a, b) => a - b)[60];
    return ref - bv < ref * 0.035 ? 0.5 : (best + 0.5) / N;
  }

  function crop(img, x0, x1) {
    const w = x1 - x0, o = new Uint8Array(w * img.h);
    for (let y = 0; y < img.h; y++) o.set(img.d.subarray(y * img.w + x0, y * img.w + x1), y * w);
    return { d: o, w, h: img.h };
  }

  /* Dunkle Reste vom Tisch am Rand weiß machen (nur ein schmaler Streifen, nur was am Rand hängt) */
  function cleanBorder(img) {
    const { d, w, h } = img, B = Math.round(Math.min(w, h) * 0.035), st = [];
    const inB = (x, y) => x < B || y < B || x >= w - B || y >= h - B;
    const go = (x, y) => { const p = y * w + x; if (d[p] < 215 && inB(x, y)) { d[p] = 255; st.push(p); } };
    for (let x = 0; x < w; x++) { go(x, 0); go(x, h - 1); }
    for (let y = 0; y < h; y++) { go(0, y); go(w - 1, y); }
    while (st.length) {
      const p = st.pop(), x = p % w, y = (p / w) | 0;
      if (x > 0) go(x - 1, y); if (x < w - 1) go(x + 1, y); if (y > 0) go(x, y - 1); if (y < h - 1) go(x, y + 1);
    }
    return img;
  }

  /* Schärfemaß, unabhängig von der Textmenge */
  function sharpness(img) {
    const { d, w, h } = img; let s = 0, l = 0, n = 0, m = 0;
    for (let y = (h * 0.1) | 0; y < h * 0.9; y += 3) for (let x = (w * 0.1) | 0; x < w * 0.9; x += 2) {
      const p = y * w + x, e = 4 * d[p] - d[p - 1] - d[p + 1] - d[p - w] - d[p + w];
      l += e * e; s += d[p] * d[p]; m += d[p]; n++;
    }
    const v = s / n - (m / n) ** 2;
    return v < 60 ? null : l / n / v; // fast leere Seite: keine Aussage
  }

  /* Fingerabdruck für die Doppelt-Erkennung */
  const SW = 72, SH = 104;
  function signature(img) {
    const { d, w, h } = img, s = new Float32Array(SW * SH), c = new Uint16Array(SW * SH);
    for (let y = 0; y < h; y += 2) { const r = ((y * SH / h) | 0) * SW; for (let x = 0; x < w; x += 2) { const k = r + ((x * SW / w) | 0); s[k] += 255 - d[y * w + x]; c[k]++; } }
    for (let i = 0; i < s.length; i++) s[i] /= c[i] || 1;
    /* nur waagerechte Abweichung zählt, sonst sehen sich alle Textseiten wegen gleicher Zeilen ähnlich */
    const b = new Float32Array(s.length), R = 4;
    for (let y = 0; y < SH; y++) for (let x = 0; x < SW; x++) {
      let m = 0, n = 0; for (let k = Math.max(0, x - R); k <= Math.min(SW - 1, x + R); k++) { m += s[y * SW + k]; n++; }
      b[y * SW + x] = m / n;
    }
    for (let i = 0; i < s.length; i++) s[i] -= b[i];
    return s;
  }
  function similarity(a, b) {
    let best = 0;
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
      let ab = 0, aa = 0, bb = 0;
      for (let y = 6; y < SH - 6; y++) for (let x = 5; x < SW - 5; x++) { const p = a[y * SW + x], q = b[(y + dy) * SW + x + dx]; ab += p * q; aa += p * p; bb += q * q; }
      if (aa > 2e4 && bb > 2e4) best = Math.max(best, ab / Math.sqrt(aa * bb));
    }
    return best;
  }

  g.Img = { detect, pad, warp, enhance, gutter, crop, cleanBorder, sharpness, signature, similarity, boxBlur };
})(typeof self !== 'undefined' ? self : globalThis);

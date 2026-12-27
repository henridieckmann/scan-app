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

  /* Kleiner schneller 3x3-Weichzeichner für die Vorschau */
  function soft(m, w, h) {
    const t = m.slice(), o = m.slice();
    for (let y = 0; y < h; y++) for (let p = y * w + 1, e = y * w + w - 1; p < e; p++) t[p] = (m[p - 1] + m[p] + m[p + 1]) / 3;
    for (let p = w, e = (h - 1) * w; p < e; p++) o[p] = (t[p - w] + t[p] + t[p + w]) / 3;
    return o;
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

  /* Bild vorbereiten: Schrift zudecken, damit nur Papierkanten übrig bleiben */
  function closed(rgba, w, h) {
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
    const s = soft(m, w, h), f = morph(morph(s, 3, true), 3, false); f.ink = s; for (let i = 0; i < n; i++) s[i] = f[i] - s[i]; return f; // ink: was zugedeckt wurde, also Schrift und dünne Linien
  }
  /* Weg 1: helles Papier auf dunklerem Grund. Ergebnis: Viereck in Pixeln oder null */
  function byBrightness(f, w, h) {
    const n = w * h;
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
    return order(q);
  }

  /* Kantenlinien suchen (Hough), getrennt nach waagerecht und senkrecht, bis 22 Grad schräg */
  function lines(f, w, h, vert) {
    const W = vert ? h : w, H = vert ? w : h, dx = vert ? w : 1, dy = vert ? 1 : w;
    const A = 23, Z = H + 200, acc = new Float32Array(A * Z), out = [], tan = Array.from({ length: A }, (_, a) => Math.tan((a - 11) * 2 / 57.3));
    for (let y = 2; y < H - 2; y++) for (let x = 2; x < W - 2; x++) {
      const p = y * dy + x * dx, gy = f[p + 2 * dy] - f[p - 2 * dy], ay = Math.abs(gy); if (ay < 5) continue;
      const gx = f[p + 2 * dx] - f[p - 2 * dx]; if (Math.abs(gx) > ay * 0.6) continue;
      const k = Math.round(Math.atan(-gx / gy) * 57.3 / 2) + 11, v = Math.min(ay, P.cap);
      for (let a = Math.max(0, k - 3); a <= Math.min(A - 1, k + 3); a++) { const c = Math.round(y - tan[a] * (x - W / 2)) + 100; if (c >= 0 && c < Z) acc[a * Z + c] += v; }
    }
    for (let i = 0; i < P.nl; i++) {
      let b = 0, k = -1; for (let j = 0; j < acc.length; j++) if (acc[j] > b) { b = acc[j]; k = j; }
      if (k < 0 || b < W * P.votes) break;
      const a = (k / Z) | 0, c = k % Z; out.push({ m: tan[a], c: c - 100 });
      for (let da = -3; da <= 3; da++) for (let dc = -4; dc <= 4; dc++) { const p = a + da, q = c + dc; if (p >= 0 && p < A && q >= 0 && q < Z) acc[p * Z + q] = 0; }
    }
    out.push({ m: 0, c: 1, edge: true }, { m: 0, c: H - 2, edge: true }); return out;
  }
  /* Abgestimmt mit test/tune_book.js */
  const P = { cap: 24, nl: 12, votes: 1.0, jump: 18.5, neg: 0.63, rim: 0.31, mar: 0.42, min: 0.03, area: 0.5, asp: 0.73, dark: 0.32, ink: 0.13, out: 0.2, pow: 0.68, ok: 0.413 };
  /* Belege entlang einer Linie als laufende Summen: s = echter Helligkeitssprung, m = innen leeres Papier.
     Damit kostet die Bewertung eines Vierecks fast nichts, und eine Kante zählt nur, wenn sie über die ganze Seite geht. */
  function evidence(f, w, h, l, vert, side, white) {
    const W = vert ? h : w, H = vert ? w : h, dx = vert ? w : 1, dy = vert ? 1 : w, S = new Float32Array(W + 1), M = new Float32Array(W + 1), K = new Float32Array(W + 1), R = 4;
    const v = (x, y) => f[Math.max(0, Math.min(H - 1, y)) * dy + x * dx];
    for (let x = 0; x < W; x++) {
      const y = Math.round(l.c + l.m * (x - W / 2)); let e = 0, at = 0;
      if (l.edge) e = P.rim;
      else for (let o = -R; o <= R; o++) {
        const d = v(x, y + side * (o + 3)) - v(x, y + side * (o - 2)), g = Math.min(1, Math.abs(d) / P.jump) ** P.pow * (d > 0 ? 1 : P.neg) * (1 - Math.abs(o) * 0.05); if (g > e) { e = g; at = o; }
      }
      const q = Math.min(v(x, y + side * (at + 6)), v(x, y + side * (at + 10))) / white, m = Math.max(0, Math.min(1, (q - P.dark) / 0.2));
      /* Quer über einen echten Seitenrand laufen keine Schrift und keine Tabellenlinien */
      let t = 0; for (let o = -9; o <= 7; o++) { if (o > -3 && o < 3) continue; const i = f.ink[Math.max(0, Math.min(H - 1, y + side * (at + o))) * dy + x * dx]; if (i > t) t = i; }
      S[x + 1] = S[x] + e; M[x + 1] = M[x] + m; K[x + 1] = K[x] + (l.edge ? 0.5 : t > 30 ? 0 : t > 14 ? 0.5 : 1);
    }
    return { S, M, K };
  }
  /* Alle Vierecke aus den Linien bewerten. single: eine Buchseite gesucht, also hochkant. Ergebnis: Ecken in 0..1 oder null */
  const detect = (rgba, w, h, opt) => judge(prepare(rgba, w, h), w, h, opt);
  function prepare(rgba, w, h) {
    const f = closed(rgba, w, h), hist = new Uint32Array(256);
    for (let i = 0; i < f.length; i++) hist[f[i] | 0]++;
    let k = 255, c = 0; while (k > 1 && (c += hist[k]) < f.length * 0.1) k--;
    const gain = Math.min(6, 205 / Math.max(20, k)); for (let i = 0; i < f.length; i++) { f[i] = Math.min(255, f[i] * gain); f.ink[i] *= gain; } // dunkle Fotos aufhellen
    const H = lines(f, w, h, false), V = lines(f, w, h, true), b = byBrightness(f, w, h);
    if (b) for (let i = 0; i < 4; i++) {
      const p = b[i], q = b[(i + 1) % 4]; if (i % 2) { const m = (q[0] - p[0]) / (q[1] - p[1] || 1); if (Math.abs(m) < 0.5) V.push({ m, c: p[0] + m * (h / 2 - p[1]) }); } else { const m = (q[1] - p[1]) / (q[0] - p[0] || 1); if (Math.abs(m) < 0.5) H.push({ m, c: p[1] + m * (w / 2 - p[0]) }); }
    }
    /* Papierhelligkeit in der Bildmitte */
    const mid = []; for (let y = h * 0.25 | 0; y < h * 0.75; y += 4) for (let x = w * 0.2 | 0; x < w * 0.8; x += 4) mid.push(f[y * w + x]); mid.sort((a, b) => a - b); 
    /* Flächensumme der bedruckten Punkte, um Druck außerhalb eines Vierecks sofort zählen zu können */
    const I = new Uint32Array((w + 1) * (h + 1)); for (let y = 0; y < h; y++) { let s = 0; for (let x = 0; x < w; x++) { if (f.ink[y * w + x] > 30) s++; I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + s; } }
    return { f, H, V, I, white: mid[mid.length * 0.8 | 0] || 1 };
  }
  function judge({ f, H, V, I, white }, w, h, opt) {
    const print = (x0, y0, x1, y1) => { const c = (v, m) => Math.max(0, Math.min(m, Math.round(v))); x0 = c(x0, w); x1 = c(x1, w); y0 = c(y0, h); y1 = c(y1, h); const a = (x1 - x0) * (y1 - y0), W = w + 1; return x1 <= x0 || y1 <= y0 ? 0 : (I[y1 * W + x1] - I[y0 * W + x1] - I[y1 * W + x0] + I[y0 * W + x0]) / a; };
    const single = !opt || opt.single !== false, hint = opt && opt.hint;
    for (const l of H) { l.a = evidence(f, w, h, l, false, 1, white); l.b = evidence(f, w, h, l, false, -1, white); }
    for (const l of V) { l.a = evidence(f, w, h, l, true, 1, white); l.b = evidence(f, w, h, l, true, -1, white); }
    const meet = (l, v) => { const y = (l.c + l.m * (v.c - v.m * h / 2 - w / 2)) / (1 - l.m * v.m); return [v.c + v.m * (y - h / 2), y]; };
    const mean = (A, a, b, n) => { a = Math.max(0, Math.min(n - 1, Math.round(a))); b = Math.max(a + 1, Math.min(n, Math.round(b))); return (A[b] - A[a]) / (b - a); };
    let bv = 0, best = null;
    for (const t of H) for (const u of H) {
      if (u.c - t.c < h * 0.25) continue;
      for (const l of V) for (const r of V) {
        if (r.c - l.c < w * 0.25) continue;
        const A = meet(t, l), B = meet(t, r), C = meet(u, r), D = meet(u, l), q = [A, B, C, D]; let out = false;
        for (const p of q) if (p[0] < -w * 0.06 || p[1] < -h * 0.06 || p[0] > w * 1.06 || p[1] > h * 1.06) out = true;
        if (out) continue;
        const cx = (A[0] + B[0] + C[0] + D[0]) / 4 / w, cy = (A[1] + B[1] + C[1] + D[1]) / 4 / h, ar = polyArea(q) / (w * h);
        if (ar < 0.13 || Math.abs(cx - 0.5) > 0.27 || Math.abs(cy - 0.5) > 0.27) continue;
        const s = [mean(t.a.S, A[0], B[0], w), mean(u.b.S, D[0], C[0], w), mean(l.a.S, A[1], D[1], h), mean(r.b.S, B[1], C[1], h)], mn = Math.min(...s); if (mn < 0.2) continue;
        const m = [mean(t.a.M, A[0], B[0], w), mean(u.b.M, D[0], C[0], w), mean(l.a.M, A[1], D[1], h), mean(r.b.M, B[1], C[1], h)];
        const sv = (s[0] + s[1] + s[2] + s[3]) / 4 * (1 - P.min) + mn * P.min, mv = (m[0] + m[1] + m[2] + m[3]) / 8 + Math.min(...m) / 2;
        let v = sv * (1 - P.mar + P.mar * mv) * (1 - P.area + P.area * Math.min(1, Math.sqrt(ar) * 1.15));
        const n = [mean(t.a.K, A[0], B[0], w), mean(u.b.K, D[0], C[0], w), mean(l.a.K, A[1], D[1], h), mean(r.b.K, B[1], C[1], h)]; v *= 1 - P.ink + P.ink * ((n[0] + n[1] + n[2] + n[3]) / 8 + Math.min(...n) / 2);
        /* Geht der Druck über oder unter dem Viereck weiter, ist es nur ein Stück der Seite */
        { const x0 = Math.max(A[0], D[0]), x1 = Math.min(B[0], C[0]), y0 = Math.max(A[1], B[1]), y1 = Math.min(C[1], D[1]), ym = Math.min(A[1], B[1]) - 4, yn = Math.max(C[1], D[1]) + 4, z = print(x0, y0, x1, y1) + 0.02, Q = h * 0.16; v *= 1 - P.out * Math.min(1, (ym > h * 0.04 ? print(x0, ym - Q, x1, ym) : 0) / z * 0.7 + (yn < h * 0.96 ? print(x0, yn, x1, yn + Q) : 0) / z * 0.7); }
        if (single) { const g = (dist(A, B) + dist(C, D)) / (dist(A, D) + dist(B, C)), off = Math.max(0, 0.58 - g, g - 0.8); v *= 1 - P.asp * Math.min(1, off * 3); }
        /* Bestätigt den Rand, den die Vorschau gerade zeigt */
        if (hint) { let far = 0; for (let i = 0; i < 4; i++) far = Math.max(far, Math.hypot(q[i][0] / w - hint[i][0], q[i][1] / h - hint[i][1])); if (far < 0.06) v *= 1 + 0.12 * (1 - far / 0.06); }
        if (opt && opt.each) opt.each(q, v, { s, m, n }); // nur für Tests
        if (v > bv) { bv = v; best = q; }
      }
    }
    if (!best || bv < P.ok) return null;
    const cl = v => Math.max(0, Math.min(1, v)), res = best.map(p => [cl(p[0] / w), cl(p[1] / h)]); res.score = bv; return res;
  }

  /* Kanten im großen Foto nachmessen: quer zu jeder Seite den stärksten Sprung suchen und eine Gerade durchlegen */
  function refine(rgba, w, h, quadNorm) {
    const q = quadNorm.map(p => [p[0] * w, p[1] * h]), c = [0, 0]; q.forEach(p => { c[0] += p[0] / 4; c[1] += p[1] / 4; });
    const R = Math.round(Math.max(w, h) / 60), S = 3, L = [];
    const px = (x, y) => { const i = ((y | 0) * w + (x | 0)) * 4; return Math.min(rgba[i], rgba[i + 1], rgba[i + 2]); };
    for (let i = 0; i < 4; i++) {
      const a = q[i], b = q[(i + 1) % 4], len = dist(a, b) || 1, tx = (b[0] - a[0]) / len, ty = (b[1] - a[1]) / len; let nx = -ty, ny = tx;
      if ((c[0] - a[0]) * nx + (c[1] - a[1]) * ny < 0) { nx = -nx; ny = -ny; }
      let P = [];
      for (let k = 0; k < 60; k++) {
        const u = len * (0.06 + 0.88 * k / 59), v = [];
        for (let o = -R - 5 * S; o <= R + 5 * S; o += S) {
          let t = 0, n = 0; for (let j = -6; j <= 6; j += 3) { const x = a[0] + tx * (u + j) + nx * o, y = a[1] + ty * (u + j) + ny * o; if (x >= 0 && y >= 0 && x < w && y < h) { t += px(x, y); n++; } }
          v.push(n ? t / n : null);
        }
        let best = 7, at = null;
        for (let m = 5; m < v.length - 5; m++) {
          let I = 0, O = 0, ok = true; for (let j = 1; j <= 4; j++) { if (v[m + j] == null || v[m - j] == null) { ok = false; break; } I += v[m + j]; O += v[m - j]; }
          if (!ok) continue; const d = (I - O) / 4, sc = d > 0 ? d : -d * 0.6; if (sc > best) { best = sc; at = -R - 5 * S + m * S; }
        }
        if (at != null) P.push([u, at]);
      }
      let m = 0, y0 = 0;
      if (P.length >= 18) {
        /* robuste Gerade: Paar mit den meisten Treffern, danach Ausgleich */
        let bn = 0, set = [];
        for (let x = 0; x < P.length; x += 2) for (let y = x + 12; y < P.length; y += 2) {
          const mm = (P[y][1] - P[x][1]) / (P[y][0] - P[x][0]), t = P.filter(p => Math.abs(p[1] - P[x][1] - mm * (p[0] - P[x][0])) < 7); if (t.length > bn) { bn = t.length; set = t; }
        }
        if (bn >= 14) {
          const n = set.length, mx = set.reduce((t, p) => t + p[0], 0) / n, my = set.reduce((t, p) => t + p[1], 0) / n;
          let sxy = 0, sxx = 0; set.forEach(p => { sxy += (p[0] - mx) * (p[1] - my); sxx += (p[0] - mx) ** 2; }); m = sxy / (sxx || 1); y0 = my - m * mx;
        }
      }
      L.push([[a[0] + nx * y0, a[1] + ny * y0], [b[0] + nx * (y0 + m * len), b[1] + ny * (y0 + m * len)]]);
    }
    const out = L.map((l, i) => {
      const [p, r] = L[(i + 3) % 4], [s, t] = l, d1 = [r[0] - p[0], r[1] - p[1]], d2 = [t[0] - s[0], t[1] - s[1]], den = d1[0] * d2[1] - d1[1] * d2[0];
      if (Math.abs(den) < 1e-6) return q[i];
      const k = ((s[0] - p[0]) * d2[1] - (s[1] - p[1]) * d2[0]) / den, x = [p[0] + d1[0] * k, p[1] + d1[1] * k]; return dist(x, q[i]) < R * 2.2 ? x : q[i];
    });
    return out.map(p => [Math.min(1, Math.max(0, p[0] / w)), Math.min(1, Math.max(0, p[1] / h))]);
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
      v.sort((a, b) => a - b); dil[y * bw + x] = v[(v.length * 0.5) | 0];
    }
    const med = Float32Array.from(dil).sort()[(dil.length * 0.6) | 0];
    for (let i = 0; i < dil.length; i++) dil[i] = Math.max(dil[i], med * 0.42, 24);
    bg = boxBlur(dil, bw, bh, 1);
    /* Bild auf Papierweiß = 200 normieren */
    const at = (map, fn) => {
      const row = new Float32Array(bw + 1);
      for (let y = 0; y < h; y++) {
        const v = Math.min(bh - 1.001, Math.max(0, (y + 0.5) / B - 0.5)), iy = v | 0, fy = v - iy;
        for (let i = 0; i < bw; i++) row[i] = map[iy * bw + i] * (1 - fy) + map[Math.min(bh - 1, iy + 1) * bw + i] * fy;
        row[bw] = row[bw - 1]; fn(y, row, Math.min(bh - 1, (y / B) | 0) * bw);
      }
    };
    const ix = new Int32Array(w), fx = new Float32Array(w), n = new Uint8Array(w * h);
    for (let x = 0; x < w; x++) { const u = Math.min(bw - 1.001, Math.max(0, (x + 0.5) / B - 0.5)); ix[x] = u | 0; fx[x] = u - ix[x]; }
    at(bg, (y, row) => { for (let x = 0, o = y * w; x < w; x++, o++) { const v = d[o] * 200 / (row[ix[x]] * (1 - fx[x]) + row[ix[x] + 1] * fx[x]); n[o] = v > 255 ? 255 : v; } });
    /* Dunkelheit gegenüber dem Papier, leicht nachgeschärft */
    const k = new Uint8Array(w * h); let ns = 0, nc = 0;
    for (let y = 1; y < h - 1; y++) for (let x = 1, o = y * w + 1; x < w - 1; x++, o++) {
      const m = (n[o - w - 1] + n[o - w] + n[o - w + 1] + n[o - 1] + n[o] + n[o + 1] + n[o + w - 1] + n[o + w] + n[o + w + 1]) / 9, e = n[o] - m, v = 200 - (m + e * (m > 193 ? 0.2 : 1.8)); // reines Papier nicht schärfen, sonst rauscht es
      k[o] = v < 0 ? 0 : v > 200 ? 200 : v;
      if (m > 192 && (o & 7) === 0) { ns += Math.abs(e); nc++; }
    }
    /* Wie dunkel ist die Schrift hier? Blasser Druck wird so genauso schwarz wie kräftiger */
    let ink = new Float32Array(bw * bh);
    for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++) {
      hist.fill(0); let c = 0; const x1 = Math.min(w, bx * B + B), y1 = Math.min(h, by * B + B);
      for (let y = by * B; y < y1; y++) for (let x = bx * B; x < x1; x += 2) { hist[k[y * w + x]]++; c++; }
      let t = c * 0.05, v = 200; while (v > 0 && (t -= hist[v]) > 0) v--; ink[by * bw + bx] = v;
    }
    const top = Float32Array.from(ink).sort()[(ink.length * 0.97) | 0], noise = nc ? ns / nc : 1, big = new Float32Array(bw * bh);
    for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
      let v = 0; for (let j = Math.max(0, y - 2); j <= Math.min(bh - 1, y + 2); j++) for (let i = Math.max(0, x - 2); i <= Math.min(bw - 1, x + 2); i++) if (ink[j * bw + i] > v) v = ink[j * bw + i];
      big[y * bw + x] = Math.max(v, top * 0.3, 36);
    }
    ink = boxBlur(big, bw, bh, 1);
    const lo = Math.max(11, Math.min(26, noise * 5)), out = new Uint8Array(w * h);
    /* Im dunklen Falz rauscht es stärker, dort später als Schrift werten */
    const los = Float32Array.from(bg, b => Math.min(70, lo * Math.min(3.2, Math.max(1, (med / b) ** 1.5))));
    at(ink, (y, row, r0) => {
      for (let x = 0, o = y * w; x < w; x++, o++) {
        const v = (row[ix[x]] * (1 - fx[x]) + row[ix[x] + 1] * fx[x]) * 0.56, lo = los[r0 + Math.min(bw - 1, (x / B) | 0)], hi = v < lo + 12 ? lo + 12 : v;
        let t = (k[o] - lo) / (hi - lo); t = t < 0 ? 0 : t > 1 ? 1 : t; const g = 255 * (1 - t * t * (3 - 2 * t)) | 0; out[o] = g > 250 ? 255 : g;
      }
    });
    for (let x = 0; x < w; x++) out[x] = out[(h - 1) * w + x] = 255; for (let y = 0; y < h; y++) out[y * w] = out[y * w + w - 1] = 255;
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
    const sure = ref - bv >= ref * 0.035; return { cut: sure ? (best + 0.5) / N : 0.5, sure };
  }

  function crop(img, x0, x1) {
    const w = x1 - x0, o = new Uint8Array(w * img.h);
    for (let y = 0; y < img.h; y++) o.set(img.d.subarray(y * img.w + x0, y * img.w + x1), y * w);
    return { d: o, w, h: img.h };
  }

  /* Laufen die Textzeilen waagerecht? >1 ja, <1 eher senkrecht. Blockweise, damit gewölbte Zeilen nicht stören */
  function upright(img) {
    const { d, w, h } = img, K = 6; let R = 1, C = 1;
    for (let by = 1; by < K; by++) for (let bx = 1; bx < K; bx++) {
      const x0 = (bx - 0.5) * w / K | 0, y0 = (by - 0.5) * h / K | 0, n = Math.min(w, h) / K / 2 | 0, r = new Float32Array(n), c = new Float32Array(n);
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const v = d[(y0 + y * 2) * w + x0 + x * 2]; r[y] += v / n; c[x] += v / n; }
      for (let i = 2; i < n; i++) { R += (r[i] - r[i - 2]) ** 2; C += (c[i] - c[i - 2]) ** 2; }
    }
    return R / C;
  }

  /* Daumen, Falzstriche und dunkle Ecken entfernen: große dunkle Flecken, die nur am Rand liegen. Text bleibt */
  function cleanBlobs(img) {
    const { d, w, h } = img, Z = 4, W = Math.ceil(w / Z), H = Math.ceil(h / Z), g = new Uint8Array(W * H), lab = new Uint8Array(W * H);
    for (let y = 0; y < h; y++) { const r = (y >> 2) * W, o = y * w; for (let x = 0; x < w; x++) if (d[o + x] < 170) g[r + (x >> 2)] = 1; }
    const st = [], e = Math.max(2, Math.round(W * 0.012)), sx = W * 0.15, sy = H * 0.12, nx = W * 0.08;
    for (let i = 0; i < g.length; i++) {
      if (!g[i] || lab[i]) continue;
      const all = [i]; lab[i] = 1; st.push(i); let x0 = W, x1 = 0, y0 = H, y1 = 0;
      while (st.length) {
        const p = st.pop(), x = p % W, y = (p / W) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const a = x + dx, b = y + dy, q = b * W + a; if (a >= 0 && b >= 0 && a < W && b < H && g[q] && !lab[q]) { lab[q] = 1; st.push(q); all.push(q); } }
      }
      const L = x0 <= e, Rr = x1 >= W - 1 - e, T = y0 <= e, B = y1 >= H - 1 - e, side = x1 < sx || x0 > W - sx, cap = y1 < sy || y0 > H - sy, bh = y1 - y0, bw = x1 - x0;
      const blob = ((L || Rr) && side && (bh > H * 0.035 || T || B)) || ((T || B) && cap && (bw > W * 0.08 || L || Rr)), streak = (x1 < nx || x0 > W - nx) && bh > H * 0.1;
      if (blob || streak) for (const p of all) {
        const cx = p % W, cy = (p / W) | 0;
        for (let y = Math.max(0, cy * Z - Z); y < Math.min(h, cy * Z + 2 * Z); y++) for (let x = Math.max(0, cx * Z - Z); x < Math.min(w, cx * Z + 2 * Z); x++) d[y * w + x] = 255;
      }
    }
    return img;
  }

  /* Dunkle Reste vom Tisch am Rand weiß machen (nur ein schmaler Streifen, nur was am Rand hängt) */
  function cleanBorder(img) {
    const { d, w, h } = img, B = Math.round(Math.min(w, h) * 0.045), st = [], E = Math.round(Math.min(w, h) * 0.006);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { if (y >= E && y < h - E && x === E) x = w - E; d[y * w + x] = 254; }
    const inB = (x, y) => x < B || y < B || x >= w - B || y >= h - B;
    const go = (x, y) => { const p = y * w + x; if ((d[p] < 215 || d[p] === 254) && inB(x, y)) { d[p] = 255; st.push(p); } };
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

  g.Img = { P, detect, prepare, judge, refine, pad, warp, enhance, gutter, crop, cleanBorder, cleanBlobs, upright, sharpness, signature, similarity, boxBlur };
})(typeof self !== 'undefined' ? self : globalThis);

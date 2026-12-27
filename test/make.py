"""Erzeugt künstliche Fotos von Buch-Doppelseiten (Text, Wölbung, Falzschatten, Perspektive, Rauschen)."""
import sys, os, json, random, numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter
out = sys.argv[1]; os.makedirs(out, exist_ok=True)
W = "Der alte Leuchtturm stand seit über hundert Jahren auf der Klippe und trotzte jedem Sturm. Niemand wusste genau, weshalb die Fischer ihn größer nannten als er war, doch abends erzählten sie müde Geschichten über Schätze, Brücken und ferne Häfen. Später kehrte das Mädchen zurück, öffnete behutsam die schwere Tür und hörte draußen das Meer rauschen".split()
def make(n, seed):
    r = random.Random(seed); pw, ph = 1500, 2150
    f = ImageFont.truetype("C:/Windows/Fonts/georgia.ttf", 44); fs = ImageFont.truetype("C:/Windows/Fonts/georgia.ttf", 36)
    sp = Image.new("RGB", (pw*2, ph), (238, 233, 220)); d = ImageDraw.Draw(sp); truth = []
    for s in (0, 1):
        x0 = s*pw + (150 if s == 0 else 190); y = 190; words = [f"Seite{n*2+s+1}"]; line = words[0]
        while y < ph-260:
            w = r.choice(W)
            if d.textlength(line+" "+w, font=f) > pw-340: d.text((x0, y), line, font=f, fill=(35, 32, 30)); y += 66; line = w
            else: line += " "+w
            words.append(w)
        words = words[:len(words)-len(line.split())]
        d.text((s*pw+pw/2, ph-130), str(n*2+s+1), font=fs, fill=(35, 32, 30)); truth.append(" ".join(words))
    a = np.asarray(sp).astype(np.float32); x = np.arange(pw*2); g = np.abs(x-pw)/pw
    a *= (1-0.45*np.exp(-g/0.035)-0.10*np.exp(-g/0.2))[None, :, None]
    bend = (26*np.exp(-g/0.12)).astype(int)                       # Wölbung an der Mitte
    b = np.zeros((ph+60, pw*2, 3), np.float32); al = np.zeros((ph+60, pw*2), np.float32)
    for i in x: b[bend[i]:bend[i]+ph, i] = a[:, i]; al[bend[i]:bend[i]+ph, i] = 255
    b = Image.fromarray(np.dstack([b, al]).clip(0, 255).astype(np.uint8), "RGBA")
    FW, FH = 3840, 2160; j = lambda k: r.uniform(-k, k)
    dst = [(420+j(60), 120+j(40)), (3420+j(60), 110+j(40)), (3480+j(60), 2050+j(40)), (360+j(60), 2060+j(40))]
    src = [(0, 0), (b.width, 0), (b.width, b.height), (0, b.height)]
    M = []; B = []
    for (X, Y), (u, v) in zip(dst, src): M += [[X, Y, 1, 0, 0, 0, -u*X, -u*Y], [0, 0, 0, X, Y, 1, -v*X, -v*Y]]; B += [u, v]
    c = np.linalg.solve(np.array(M), np.array(B)); wp = b.transform((FW, FH), Image.PERSPECTIVE, c, Image.BICUBIC)
    rng = np.random.default_rng(seed); base = np.zeros((FH, FW, 3), np.float32)+np.array([112, 78, 52]); base += (np.sin(np.arange(FH)/23)*9)[:, None, None]
    bg = Image.fromarray(base.clip(0, 255).astype(np.uint8)); bg.paste(wp, (0, 0), wp)
    a = np.asarray(bg.filter(ImageFilter.GaussianBlur(1.1))).astype(np.float32)
    a *= (0.72+0.28*np.linspace(0, 1, FW))[None, :, None]; a += rng.normal(0, 4, (FH, FW, 1))
    Image.fromarray(a.clip(0, 255).astype(np.uint8)).save(f"{out}/b{n}.jpg", quality=88)
    return dict(quad=[[p[0]/FW, p[1]/FH] for p in dst], text=truth)
if __name__ == "__main__":
    from multiprocessing import Pool
    N = int(sys.argv[2])
    with Pool(max(2, os.cpu_count()//2)) as p: t = p.starmap(make, [(i, i+1) for i in range(N)])
    json.dump(t, open(f"{out}/truth.json", "w", encoding="utf-8"), ensure_ascii=False)

"""Aufgeschlagenes Buch, hochkant auf EINE Seite gehalten: Nachbarseite, Falz, Wölbung, Seitenstapel, Daumen, wenig Licht.
Aufruf: python test/make_book.py <ordner> [anzahl]. Schreibt k<n>.rgba (1080x1920), ks<n>.rgba (202x360), truth_k.json."""
import sys, json, random, numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter
from multiprocessing import Pool
from make import W
FW, FH, CW, CH = 1080, 1920, 3000, 2800
def coeffs(dst, src):
    A = []; B = []
    for (x, y), (u, v) in zip(dst, src): A += [[x, y, 1, 0, 0, 0, -u*x, -u*y], [0, 0, 0, x, y, 1, -v*x, -v*y]]; B += [u, v]
    return np.linalg.solve(np.array(A, float), np.array(B, float))
def page(r, pw, ph, ink, tone):
    im = Image.new("RGB", (pw, ph), tone); d = ImageDraw.Draw(im); f = ImageFont.truetype("C:/Windows/Fonts/georgia.ttf", 27); y = 130; pic = r.random() < .3; py = r.randint(300, 700)
    if r.random() < .4:  # Tabelle mit Fotospalte wie im Trainingsbuch
        x0, x1, xm = 130, pw-60, int(pw*.52); n = r.randint(2, 4); H = (ph-430)//n; d.text((250, 110), " ".join(r.choice(W).upper() for _ in "abcd"), font=f, fill=(ink,)*3)
        for i in range(n):
            t = 200+i*H; g = np.random.default_rng(r.randint(0, 9999)).integers(20, 130, (6, 9), dtype=np.uint8); im.paste(Image.fromarray(g).resize((xm-x0-6, H-60), Image.BICUBIC).convert("RGB"), (x0+3, t+30)); d.rectangle((x0, t, x1, t+H), outline=(ink,)*3, width=4)
            if r.random() < .5: d.rectangle((xm+4, t+30, x1-10, t+H-30), fill=tuple(int(c*.93) for c in tone))
            for j in range(3): d.text((xm+60, t+H//2-60+40*j), " ".join(r.choice(W) for _ in "ab"), font=f, fill=(ink,)*3)
        d.line((xm, 200, xm, 200+n*H), fill=(ink,)*3, width=4); return im
    while y < ph-170:
        if pic and py < y < py+380:
            d.rectangle((110, y, pw-110, y+380), fill=tuple(r.randint(40, 150) for _ in "rgb")); y += 420; pic = False; continue
        line = ""
        while d.textlength(line, font=f) < pw-300: line += r.choice(W)+" "
        if r.random() > .06: d.text((110, y), line[:62], font=f, fill=(ink,)*3)
        y += 43
    return im
def make(out, n, seed=100, big=True):
    r = random.Random(seed+n); rng = np.random.default_rng(seed+n); table = ["holz", "stein", "weiss", "dunkel", "decke", "falten"][n % 6]
    pw = r.randint(800, 940); ph = int(pw*r.uniform(1.38, 1.6)); tone = r.choice([(238, 234, 222), (228, 218, 196), (243, 242, 239)]); ink = r.choice([30, 60, 90]); right = r.random() < .5
    yy, xx = np.mgrid[0:CH, 0:CW].astype(np.float32)
    if table == "holz": bg = np.array([128, 92, 62])+(np.sin(yy/33+np.sin(xx/300)*2)*14)[..., None]
    elif table == "dunkel": bg = np.full((CH, CW, 3), 42.)
    else:
        bg = np.full((CH, CW, 3), {"stein": 196., "weiss": 212., "decke": 120., "falten": 178.}[table])
        s = 14 if table == "stein" else 40
        if table == "falten":
            for z in (260, 90): bg = bg+((np.asarray(Image.fromarray(rng.integers(0, 256, (CH//z+2, CW//(z*3)+2), dtype=np.uint8)).rotate(0).resize((CW*2, CH*2), Image.BICUBIC).rotate(r.uniform(20, 70)).crop((CW//2, CH//2, CW//2+CW, CH//2+CH))).astype(np.float32)-128)*.33)[..., None]
        elif table != "weiss":
            sp = np.asarray(Image.fromarray(rng.integers(0, 256, (CH//s, CW//s), dtype=np.uint8)).resize((CW, CH), Image.BICUBIC)).astype(np.float32); bg = bg-((sp > 190)*(60 if table == "stein" else -45))[..., None]
    x0, y0 = CW//2-pw, (CH-ph)//2
    spread = np.zeros((ph+200, 2*pw, 4), np.float32); a = np.concatenate([np.asarray(page(r, pw, ph, ink, tone)), np.asarray(page(r, pw, ph, ink, tone))], 1).astype(np.float32)
    amp = r.choice([r.uniform(0, 30), r.uniform(30, 85)]); u = np.abs(np.arange(2*pw)-pw)/pw; lift = amp*np.exp(-((u-.18)/.16)**2); g = 1-r.uniform(.3, .62)*np.exp(-u/.045)-.10*np.exp(-u/.2)  # Wölbung und Falzschatten
    for x in range(2*pw): o = int(100-lift[x]); spread[o:o+ph, x, :3] = a[:, x]*g[x]; spread[o:o+ph, x, 3] = 1
    bg = np.asarray(bg, np.float32).copy(); st = r.randint(0, 6)
    mask = np.zeros((CH, CW), np.float32); mask[y0+14:y0+ph+14, x0-8*st-10:x0+2*pw+8*st+10] = 1; mask = np.asarray(Image.fromarray((mask*255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(16))).astype(np.float32)/255; bg *= (1-.35*mask)[..., None]
    for i in range(st, 0, -1):  # Seitenstapel an den Außenkanten
        c = 214 if i % 2 else 168; bg[y0+4:y0+ph+i, x0-8*i:x0] = c; bg[y0+4:y0+ph+i, x0+2*pw:x0+2*pw+8*i] = c
    al = spread[..., 3:]; reg = bg[y0-100:y0+ph+100, x0:x0+2*pw]; reg[:] = reg*(1-al)+spread[..., :3]*al
    L = x0+pw if right else x0; edge = lambda x: y0-lift[min(2*pw-1, max(0, int(x-x0)))]
    q = np.array([[L, edge(L)], [L+pw, edge(L+pw-1)], [L+pw, edge(L+pw-1)+ph], [L, edge(L)+ph]], float)
    # Kamera: Seite füllt 74-92 % der Breite, leicht gekippt, versetzt, gedreht
    k = FW*r.choice([r.uniform(.6, .92), r.uniform(.72, .92), r.uniform(.9, 1.02)])/pw; t = np.radians(r.uniform(-9, 9)); c0 = np.array([L+pw/2, y0+ph/2]); off = np.array([r.uniform(-.05, .05)*FW, r.uniform(-.06, .06)*FH]); p1, p2 = r.uniform(-7e-5, 7e-5), r.uniform(-7e-5, 7e-5)
    def cam(p): v = (np.asarray(p)-c0)*k; v = np.array([v[0]*np.cos(t)-v[1]*np.sin(t), v[0]*np.sin(t)+v[1]*np.cos(t)]); return v/(1+p1*v[0]+p2*v[1])+[FW/2, FH/2]+off
    src = [(L-300, y0-300), (L+pw+300, y0-300), (L+pw+300, y0+ph+300), (L-300, y0+ph+300)]
    im = Image.fromarray(bg.clip(0, 255).astype(np.uint8)).transform((FW, FH), Image.PERSPECTIVE, coeffs([cam(p) for p in src], src), Image.BICUBIC, fillcolor=(90, 80, 70))
    Q = [cam(p) for p in q]; d = ImageDraw.Draw(im); thumb = r.random() < .45
    if thumb:  # Daumen hält die Außenkante fest
        i = (1, 2) if right else (0, 3); m = Q[i[0]]*.35+Q[i[1]]*.65; s = 1 if right else -1; d.ellipse((m[0]-90, m[1]-75, m[0]+90, m[1]+75), fill=(196, 146, 118)); d.rectangle((min(m[0], m[0]+s*400), m[1]-75, max(m[0], m[0]+s*400), m[1]+75), fill=(196, 146, 118))
    dim = r.choice([1, .8, .5, .33]); Y, X = np.mgrid[0:FH, 0:FW]; f = np.asarray(im.filter(ImageFilter.GaussianBlur(.9))).astype(np.float32); ang = r.uniform(0, 6.28)
    f *= (dim*(.78+.22*(np.cos(ang)*(X/FW-.5)+np.sin(ang)*(Y/FH-.5))*1.6))[..., None]; hx, hy = r.uniform(.3, .7)*FW, r.uniform(.3, .7)*FH; f *= (1+.3*np.exp(-((X-hx)**2+(Y-hy)**2)/(2*300**2)))[..., None]
    f += rng.normal(0, 3+4*(1-dim), (FH, FW, 1)); im = Image.fromarray(f.clip(0, 255).astype(np.uint8)); ra = im.convert("RGBA"); big and open(f"{out}/k{n}.rgba", "wb").write(ra.tobytes()); open(f"{out}/{'ks' if big else 'kt'}{n}.rgba", "wb").write(ra.resize((202, 360), Image.BOX).tobytes()); big and im.resize((270, 480)).save(f"{out}/kk{n}.png")
    return dict(table=table, dim=dim, thumb=thumb, stack=st, quad=[p.tolist() for p in Q])
if __name__ == "__main__":
    o = sys.argv[1]; N = int(sys.argv[2]) if len(sys.argv) > 2 else 40; M = int(sys.argv[3]) if len(sys.argv) > 3 else 0  # M = kleine Fotos zum Abstimmen
    with Pool(7) as p:
        json.dump(p.starmap(make, [(o, i) for i in range(N)]), open(o+"/truth_k.json", "w"))
        if M: json.dump(p.starmap(make, [(o, i, 5000, False) for i in range(M)]), open(o+"/truth_kt.json", "w"))

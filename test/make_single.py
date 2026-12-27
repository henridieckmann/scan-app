"""Hochkante Einzelseiten unter schwierigen Bedingungen: heller Tisch, blasser Druck, runde Ecken, Schatten."""
import sys, json, random, math, numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter
from multiprocessing import Pool
from make import W
CASES = [("holz", 40, 0), ("stein", 150, 3), ("stein", 60, -5), ("weiss", 150, 2), ("weiss", 40, -2), ("holz", 170, 6)]
def make(out, n):
    table, ink, ang = CASES[n]; r = random.Random(n); rng = np.random.default_rng(n); FW, FH = 2160, 3840; pw, ph = 1560, 2500
    paper = Image.new("RGB", (pw, ph), (236, 233, 224)); d = ImageDraw.Draw(paper); f = ImageFont.truetype("C:/Windows/Fonts/calibril.ttf", 46); y = 260; words = []; line = ""
    while y < ph-300:
        w = r.choice(W)
        if d.textlength(line+" "+w, font=f) > pw-320: d.text((160, y), line, font=f, fill=(ink,)*3); words += line.split(); y += 72; line = w
        else: line = (line+" "+w).strip()
    m = Image.new("L", (pw, ph), 0); ImageDraw.Draw(m).rounded_rectangle((0, 0, pw, ph), 70, fill=255)
    yy, xx = np.mgrid[0:FH, 0:FW]
    if table == "holz": bg = np.array([118, 84, 58])+(np.sin(yy/21)*8)[..., None]
    else:
        base = 205 if table == "stein" else 214; bg = np.full((FH, FW, 3), base, np.float32)
        if table == "stein":
            sp = np.asarray(Image.fromarray(rng.integers(0, 256, (FH//9, FW//9), dtype=np.uint8)).resize((FW, FH), Image.BICUBIC)).astype(np.float32); bg = bg-((sp > 205)*70)[..., None]
    bg = Image.fromarray(bg.clip(0, 255).astype(np.uint8)); lay = Image.new("RGBA", (FW, FH)); paper.putalpha(m); lay.paste(paper, ((FW-pw)//2, (FH-ph)//2)); lay = lay.rotate(ang, Image.BICUBIC)
    sh = Image.new("L", (FW, FH), 0); sh.paste(90, (18, 24), lay.split()[3]); sh = sh.filter(ImageFilter.GaussianBlur(14)); bg = Image.composite(Image.new("RGB", (FW, FH)), bg, sh); bg.paste(lay, (0, 0), lay)
    a = np.asarray(bg.filter(ImageFilter.GaussianBlur(1.3))).astype(np.float32); a *= (0.62+0.38*(xx/FW*.6+yy/FH*.4))[..., None]; a += rng.normal(0, 3.5, (FH, FW, 1))
    im = Image.fromarray(a.clip(0, 255).astype(np.uint8)); im.save(f"{out}/e{n}.jpg", quality=90); im = im.convert("RGBA"); open(f"{out}/e{n}.rgba", "wb").write(im.tobytes()); open(f"{out}/es{n}.rgba", "wb").write(im.resize((202, 360), Image.BOX).tobytes())
    c = [(-pw/2, -ph/2), (pw/2, -ph/2), (pw/2, ph/2), (-pw/2, ph/2)]; t = math.radians(-ang)
    return dict(table=table, ink=ink, quad=[[FW/2+x*math.cos(t)-y*math.sin(t), FH/2+x*math.sin(t)+y*math.cos(t)] for x, y in c], text=" ".join(words))
if __name__ == "__main__":
    with Pool(3) as p: json.dump(p.starmap(make, [(sys.argv[1], i) for i in range(len(CASES))]), open(sys.argv[1]+"/truth_e.json", "w", encoding="utf-8"), ensure_ascii=False)

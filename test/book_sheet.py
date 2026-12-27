"""Führt check_book.js parallel aus, fasst zusammen, zeichnet Übersicht (grün = richtig, rot = erkannt)."""
import sys, json, subprocess, os
from PIL import Image, ImageDraw
d = sys.argv[1]; T = json.load(open(d+"/truth_k.json")); N = len(T); here = os.path.dirname(os.path.abspath(__file__)); st = -(-N//5)
old = sys.argv[2:3]; P = [subprocess.Popen(["node", here+"/check_book.js", d, str(a), str(a+st)]+old, stdout=subprocess.PIPE) for a in range(0, N, st)]; R = {}; ms = []
for p in P: j = json.loads(p.communicate()[0]); R.update(j["out"]); ms.append(j["ms"])
for k, n in (("e0", "grob"), ("e", "fein")): E = [R[str(i)][k] for i in range(N)]; print(f"{n}: {N} Fotos  gut(>95%) {sum(e > .95 for e in E)}  mittel(>90%) {sum(.9 < e <= .95 for e in E)}  falsch {sum(0 < e <= .9 for e in E)}  nicht erkannt {sum(e == 0 for e in E)}  Schnitt {sum(E)/N:.3f}  {sum(ms)/len(ms):.0f} ms")
print("Probleme:", " ".join(f"{i}:{T[i]['table']}/{T[i]['dim']}{'/D' if T[i]['thumb'] else ''}={E[i]:.2f}" for i in range(N) if E[i] <= .95))
c = Image.new("RGB", (10*182, -(-min(N, 40)//10)*322))
for i in range(min(N, 40)):
    m = Image.open(f"{d}/kk{i}.png").convert("RGB"); D = ImageDraw.Draw(m); D.polygon([(x/4, y/4) for x, y in T[i]["quad"]], outline=(0, 220, 0), width=3); q = R[str(i)]["q"]
    if q: D.polygon([(x*270, y*480) for x, y in q], outline=(255, 0, 0), width=3)
    c.paste(m.resize((180, 320)), (i % 10*182, i//10*322))
c.save(d+"/book.png")

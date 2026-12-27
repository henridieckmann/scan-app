"""Vergleicht den Text der PDF mit dem bekannten Text der künstlichen Buchseiten."""
import sys, json, difflib, pymupdf
from concurrent.futures import ProcessPoolExecutor
def one(a):
    got, want = a; g, w = got.split(), want.split()
    m = sum(b.size for b in difflib.SequenceMatcher(None, w, g, autojunk=False).get_matching_blocks()); return m, len(w)
if __name__ == "__main__":
    d = pymupdf.open(sys.argv[1]); t = [x for s in json.load(open(sys.argv[2], encoding="utf-8")) for x in s["text"]]; o = int(sys.argv[3])
    print("Seiten", len(d), "repariert", d.is_repaired, "Titel", d.metadata["title"], "Format", d[0].rect)
    with ProcessPoolExecutor(4) as p: r = list(p.map(one, [(d[i].get_text(), t[o+i]) for i in range(len(d))]))
    print("Wörter richtig: %.2f %%" % (100*sum(a for a, _ in r)/sum(b for _, b in r)), "schlechteste Seite: %.1f %%" % min(100*a/b for a, b in r))
    print("Suche 'Leuchtturm' auf Seite 1:", d[0].search_for("Leuchtturm")[:2])
    p = d[0]; [p.draw_rect(q, color=(1, 0, 0), width=.6) for q in p.search_for("Leuchtturm")]; p.get_pixmap(dpi=110).save(sys.argv[1]+".png")

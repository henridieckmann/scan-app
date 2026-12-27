"""Testserver: liefert die App und unter /bilder/ die künstlichen Buchfotos (Ordner als Argument)."""
import http.server, os, sys
root, pics = os.path.dirname(os.path.dirname(os.path.abspath(__file__))), sys.argv[1]
class H(http.server.SimpleHTTPRequestHandler):
    def translate_path(self, p):
        p = p.split("?")[0]
        if p.startswith("/bilder/"): return os.path.join(pics, os.path.basename(p))
        self.directory = root; return super().translate_path(p)
    def do_PUT(self):
        open(os.path.join(pics, os.path.basename(self.path)), "wb").write(self.rfile.read(int(self.headers["Content-Length"]))); self.send_response(200); self.end_headers()
    def end_headers(self): self.send_header("Cache-Control", "no-store"); super().end_headers()
    def log_message(self, *a): pass
http.server.ThreadingHTTPServer(("127.0.0.1", 8766), H).serve_forever()

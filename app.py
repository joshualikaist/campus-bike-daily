"""Run python app.py, then open http://127.0.0.1:8215."""
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from routing import plan
from bike import compare, DEFAULT, MODEL
from urllib.request import urlopen
from time import monotonic

CACHE = {}

def weather(key):
    if key in CACHE and monotonic()-CACHE[key][0]<600:
        return CACHE[key][1]
    lon,lat=DATA[key]["origin"]
    url=(f"https://api.open-meteo.com/v1/forecast?latitude={lat:.3f}&longitude={lon:.3f}"
         "&current=temperature_2m,precipitation,wind_speed_10m,wind_direction_10m"
         "&wind_speed_unit=ms&timezone=Asia%2FSeoul")
    with urlopen(url,timeout=5) as response:
        c=json.load(response)["current"]
    values=dict(wind=float(c["wind_speed_10m"]),direction=float(c["wind_direction_10m"]),
                temp=float(c["temperature_2m"]),rain=float(c["precipitation"]))
    result=dict(time=c["time"],values=values)
    CACHE[key]=monotonic(),result
    return result

BASE = Path(__file__).resolve().parent
DATA = json.loads((BASE/"campuses.json").read_text(encoding="utf8"))
STATIC = {"":("index.html","text/html"), "style.css":("style.css","text/css"),
          "bike.py":("bike.py","text/plain"),
          "routing.py":("routing.py","text/plain"),
          "app.py":("app.py","text/plain"),
          "campuses.json":("campuses.json","application/json"),
          "model.json":("model.json","application/json"),
          "three.min.js":("three.min.js","text/javascript"),
          "cinema.js":("cinema.js","text/javascript"),
          "pages.js":("pages.js","text/javascript"),
          "pages-worker.js":("pages-worker.js","text/javascript"),
          "film.css":("film.css","text/css"),
          "horizon.svg":("horizon.svg","image/svg+xml"),
          "world.js":("world.js","text/javascript"),
          "qrcode.js":("qrcode.js","text/javascript"),
          "view.js":("view.js","text/javascript")}


STATIC = {("web/" + k if k.endswith((".js", ".css", ".svg")) else k):
          (("web/" + file if k.endswith((".js", ".css", ".svg")) else file), mime)
          for k, (file, mime) in STATIC.items()}


class Handler(BaseHTTPRequestHandler):
    def reply(self, data, typ="application/json", code=200):
        if typ == "application/json" and not isinstance(data, bytes):
            data = json.dumps(data,ensure_ascii=False,allow_nan=False).encode()
        self.send_response(code)
        self.send_header("Content-Type",typ+"; charset=utf-8")
        self.send_header("Content-Length",str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        name = self.path[1:]
        if name in STATIC:
            filename,typ = STATIC[name]
            self.reply((BASE/filename).read_bytes(),typ)
        elif name=="data":
            schools={k:{n:x for n,x in s.items() if n not in ("edges","routes","stops")} for k,s in DATA.items()}
            self.reply(dict(defaults=DEFAULT,schools=schools,stats=MODEL["stats"]))
        elif name.startswith("weather/"):
            try:
                self.reply(weather(name.split("/")[1]))
            except (KeyError,OSError,ValueError,TypeError):
                self.reply({"error":"weather"},code=503)
        else:
            self.send_error(404)

    def do_POST(self):
        if self.path!="/compare":
            return self.send_error(404)
        try:
            size = int(self.headers["Content-Length"])
            if not 0<size<8192:
                raise ValueError("size")
            req = json.loads(self.rfile.read(size))
            school=DATA[req["id"]]
            self.reply(plan(school,req["start"],req["end"],req["params"],
                            req.get("mode","ANN"),req.get("objective","fast")))
        except (StopIteration,KeyError,IndexError,TypeError,ValueError) as exc:
            self.reply({"error":str(exc)},code=400)


if __name__=="__main__":
    import errno
    import os
    ThreadingHTTPServer.allow_reuse_address = False
    if os.environ.get("PORT"):
        server = ThreadingHTTPServer(("0.0.0.0", int(os.environ["PORT"])), Handler)
    else:
        try:
            server = ThreadingHTTPServer(("127.0.0.1", 8215), Handler)
        except OSError as exc:
            if exc.errno not in (errno.EADDRINUSE, 10048):
                raise
            server = ThreadingHTTPServer(("127.0.0.1", 8216), Handler)
    with server:
        print(f"Campus Bike Daily  http://127.0.0.1:{server.server_port}", flush=True)
        server.serve_forever()

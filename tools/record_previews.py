"""Record the README previews and the share image from the live scene.

    python3 tools/record_previews.py                    # all of them
    python3 tools/record_previews.py the-way-home       # one (names are in tools/previews/previews.js)
    python3 tools/record_previews.py --out /tmp/try     # write somewhere else

Serves the repo on http://127.0.0.1:8770 and opens it in your browser. The page it serves gets:
  - a seeded Math.random, so a recording comes out the same every time;
  - devicePixelRatio pinned to 1, so the canvas is the preview's exact size on any screen;
  - tools/previews/recorder.js, which drives the scene through its ?debug hooks and posts each frame back.
The site itself carries none of this. Keep the tab in front while it records: browsers throttle background tabs.

Each frame is reduced to the preview's size as it arrives. When a preview's frames are in, it is encoded: GIFs with
ffmpeg (one palette, ordered dither, variable frame times), stills as JPEG. Outputs default to the paths in
previews.js (docs/media/*.gif, assets/share.jpg).

Requires pillow, and ffmpeg 5.1 or later on PATH.
"""
import argparse
import io
import json
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import webbrowser
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

from PIL import Image

from paths import ROOT

PORT = 8770
NAME = r"[a-z0-9-]{1,40}"
# Two seeded mulberry32 streams. Three.js draws object ids from Math.random, so calls made directly by three.min.js get
# their own stream: the scene's own random draws then stay put if the number of Three.js objects changes.
HEAD = """<script>(function () {
  function stream(a) {
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const scene = stream(20261208), three = stream(7);
  Math.random = function () {
    const caller = (new Error().stack || '').split('\\n')[2] || '';
    return /three\\.min\\.js/.test(caller) ? three() : scene();
  };
  Object.defineProperty(window, 'devicePixelRatio', { get: () => 1 });
})();</script>"""
RECORDER = '<script type="module" src="tools/previews/recorder.js"></script>'


class Session:
    """What the browser has sent so far, and where it goes."""

    def __init__(self, out_dir, work):
        self.out_dir, self.work = out_dir, Path(work)
        self.current = None  # {'name', 'settings', 'dir', 'received'}
        self.written, self.failed = [], False
        self.done = threading.Event()

    def target(self, out):
        """The output path for a preview's `out`, which must stay inside the repo."""
        path = (ROOT / out).resolve()
        if ROOT not in path.parents or path.suffix not in (".gif", ".jpg"):
            raise ValueError(f"refusing to write {out}")
        return self.out_dir / path.name if self.out_dir else path

    def begin(self, name, settings):
        w, h = settings["size"]
        if not (16 <= w <= 4096 and 16 <= h <= 4096) or not settings["sets"]:
            raise ValueError("bad preview settings")
        settings["target"] = self.target(settings["out"])
        folder = self.work / name
        shutil.rmtree(folder, ignore_errors=True)
        folder.mkdir(parents=True)
        self.current = {"name": name, "settings": settings, "dir": folder, "received": 0}

    def frame(self, name, index, png):
        if not self.current or self.current["name"] != name:
            raise ValueError(f"frame for {name} outside its recording")
        img = Image.open(io.BytesIO(png)).convert("RGB")
        size = tuple(self.current["settings"]["size"])
        if img.size != size:
            img = img.resize(size, Image.Resampling.BOX)
        img.save(self.current["dir"] / f"{index:05d}.png")
        self.current["received"] += 1

    def end(self, name):
        rec, self.current = self.current, None
        if not rec or rec["name"] != name:
            raise ValueError(f"end of {name} outside its recording")
        settings, frames = rec["settings"], sorted(rec["dir"].glob("*.png"))
        expected = sum(s["count"] for s in settings["sets"])
        if len(frames) != expected:
            raise ValueError(f"{name}: got {len(frames)} frames, expected {expected}")
        target = settings["target"]
        target.parent.mkdir(parents=True, exist_ok=True)
        if target.suffix == ".gif":
            encode_gif(frames, settings, rec["dir"] / "frames.ffconcat", target)
        else:
            quality = settings.get("quality", 86)
            Image.open(frames[0]).save(target, "JPEG", quality=quality, optimize=True, progressive=True)
        self.written.append(target)
        count = f"{len(frames)} frame" + ("s" if len(frames) != 1 else "")
        print(f"{name}: {count} -> {target} ({target.stat().st_size // 1024} KB)", flush=True)


def encode_gif(frames, settings, listing, target):
    """One looping GIF: a global palette, ordered dither, and each frame's own duration."""
    lines, i = ["ffconcat version 1.0"], 0
    for s in settings["sets"]:
        first, last = s["hold"]
        for k in range(s["count"]):
            duration = first if k == 0 else last if k == s["count"] - 1 else settings["frame"]
            lines += [f"file '{frames[i].name}'", f"duration {duration:.2f}"]
            i += 1
    lines.append(f"file '{frames[-1].name}'")  # ffmpeg applies the last duration only to a listed next file
    listing.write_text("\n".join(lines) + "\n")
    graph = (f"split[a][b];[a]palettegen=max_colors={settings['colors']}:stats_mode=full[p];"
             "[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle")
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", str(listing),
                    "-filter_complex", graph, "-fps_mode", "vfr", "-loop", "0", str(target)], check=True)


class Handler(SimpleHTTPRequestHandler):
    session = None  # set in main()

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, fmt, *args):
        pass  # the per-request log would bury the progress lines

    def do_GET(self):
        if urlsplit(self.path).path not in ("/", "/index.html"):
            return super().do_GET()
        html = (ROOT / "index.html").read_text(encoding="utf-8")
        html = html.replace("<head>", "<head>\n" + HEAD, 1).replace("</body>", RECORDER + "\n</body>", 1)
        self.reply(200, html.encode("utf-8"), "text/html; charset=utf-8")

    def do_POST(self):
        body = self.rfile.read(int(self.headers.get("Content-Length", 0)))
        path, s = urlsplit(self.path).path, self.session
        try:
            if m := re.fullmatch(rf"/record/({NAME})/begin", path):
                s.begin(m[1], json.loads(body))
            elif m := re.fullmatch(rf"/record/({NAME})/frame/(\d{{1,5}})", path):
                s.frame(m[1], int(m[2]), body)
            elif m := re.fullmatch(rf"/record/({NAME})/end", path):
                s.end(m[1])
            elif path == "/record/finish":
                s.done.set()
            elif path == "/record/error":
                print("The page reported an error:\n" + body.decode("utf-8", "replace"), file=sys.stderr)
                s.failed = True
                s.done.set()
            else:
                return self.reply(404, b"unknown route")
        except Exception as err:  # report to the page and the terminal, then stop
            print(f"error: {err}", file=sys.stderr)
            s.failed = True
            s.done.set()
            return self.reply(400, str(err).encode("utf-8"))
        self.reply(204, b"")

    def reply(self, code, body, kind="text/plain; charset=utf-8"):
        self.send_response(code)
        if body:
            self.send_header("Content-Type", kind)
            self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


def main():
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("names", nargs="*", help="previews to record (default: all)")
    parser.add_argument("--out", type=Path, help="write the files here instead of their places in the repo")
    parser.add_argument("--port", type=int, default=PORT)
    parser.add_argument("--no-open", action="store_true", help="print the address instead of opening a browser")
    args = parser.parse_args()
    if shutil.which("ffmpeg") is None:
        sys.exit("ffmpeg is not on PATH")
    if any(not re.fullmatch(NAME, n) for n in args.names):
        sys.exit("preview names are lowercase words joined by hyphens")

    with tempfile.TemporaryDirectory(prefix="previews-") as work:
        Handler.session = session = Session(args.out.resolve() if args.out else None, work)
        server = ThreadingHTTPServer(("127.0.0.1", args.port), partial(Handler, directory=str(ROOT)))
        threading.Thread(target=server.serve_forever, daemon=True).start()
        url = f"http://127.0.0.1:{args.port}/?debug=1&still=1&record={','.join(args.names) or 'all'}"
        print(f"Recording at {url}\nKeep that tab in front until it says it is done.", flush=True)
        if not args.no_open:
            webbrowser.open(url)
        try:
            session.done.wait()
        except KeyboardInterrupt:
            session.failed = True
        server.shutdown()
    if session.failed:
        sys.exit(1)
    print("done:", ", ".join(str(p.relative_to(ROOT)) if ROOT in p.parents else str(p) for p in session.written))


if __name__ == "__main__":
    main()

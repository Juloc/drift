#!/usr/bin/env python3
"""Pictures of the tuning kit on the cars, outside the workshop hall. Not shipped.

  tools/kitprobe.py <out folder> 'cars=r34,rx7,180sx' ['cars=mx5&views=side,rearlow' ...]

Each argument is one contact sheet (tools/kitprobe.js has the parameters): a .jpg and a .json with the measured places."""
import functools, http.server, pathlib, shutil, subprocess, sys, tempfile, threading

ROOT = pathlib.Path(__file__).resolve().parent.parent
out = pathlib.Path(sys.argv[1]); out.mkdir(parents=True, exist_ok=True)
ended = threading.Event()


class Page(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, '.js': 'text/javascript', '.mjs': 'text/javascript'}

    def log_message(self, *a): pass

    def do_POST(self):
        body = self.rfile.read(int(self.headers.get('Content-Length', 0)))
        if self.path == '/end': ended.set()
        else:
            name = pathlib.Path(self.path).name
            (out / name).write_bytes(body)
            print(body.decode() if name == 'error.txt' else 'wrote ' + str(out / name), flush=True)
        self.send_response(204); self.end_headers()


web = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Page, directory=str(ROOT)))
threading.Thread(target=web.serve_forever, daemon=True).start()
chrome = shutil.which('chromium') or shutil.which('google-chrome')
for query in sys.argv[2:]:
    ended.clear()
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as profile:
        p = subprocess.Popen([chrome, '--headless=new', '--mute-audio', '--no-first-run', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--remote-debugging-port=0', '--user-data-dir=' + profile, f'http://127.0.0.1:{web.server_port}/tools/kitprobe.html?{query}'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        if not ended.wait(100): print('no answer in time: ' + query, flush=True)
        p.terminate(); p.wait()

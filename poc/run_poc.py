#!/usr/bin/env python3
"""Serve poc/ on localhost, run headless Chrome, receive JSON report via same-origin POST."""
import http.server
import os
import subprocess
import threading

POC_DIR = os.path.dirname(os.path.abspath(__file__))
CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
done = threading.Event()
result_box = []


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=POC_DIR, **kwargs)

    def log_message(self, format, *args):
        pass

    def do_POST(self):
        if self.path == "/__report":
            n = int(self.headers.get("Content-Length", "0"))
            body = self.rfile.read(n).decode("utf-8", "replace")
            result_box.append(body)
            self.send_response(200)
            self.end_headers()
            self.wfile.write(b"ok")
            done.set()
            return
        self.send_response(404)
        self.end_headers()


server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
port = server.server_address[1]
threading.Thread(target=server.serve_forever, daemon=True).start()

proc = None
try:
    url = f"http://127.0.0.1:{port}/poc-runner.html"
    proc = subprocess.Popen(
        [CHROME, "--headless=new", "--disable-gpu", "--user-data-dir=/tmp/chrome-poc-profile", url],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.PIPE,
    )
    if not done.wait(timeout=25):
        print("TIMEOUT waiting for browser PoC report")
        if proc.stderr:
            print(proc.stderr.read(1000).decode("utf-8", "replace"))
        raise SystemExit(1)
    out = result_box[0]
    with open(os.path.join(POC_DIR, "poc-result.json"), "w") as f:
        f.write(out)
    print(out)
finally:
    if proc and proc.poll() is None:
        proc.terminate()
        try:
            proc.wait(timeout=5)
        except subprocess.TimeoutExpired:
            proc.kill()
    server.shutdown()

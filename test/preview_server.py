#!/usr/bin/env python3
"""Serve the current dashboard with synthetic, local-only data.

    python3 test/preview_server.py
    http://127.0.0.1:8765/test/dashboard.html

The production index is read on every request; no copied dashboard is maintained.
Only this local preview route swaps the Supabase SDK for the test mock. Its CSP
blocks all outgoing API connections, including the insights endpoint. All other
static files, including index.html, are served unmodified.
"""

import argparse
import html
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit


ROOT = Path(__file__).resolve().parents[1]
SDK_TAG = '<script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.min.js"></script>'
MOCK_TAGS = '<script src="test/mock_sb.js"></script>\n<script src="test/dashboard-fixtures.js"></script>'
PREVIEW_CSP = (
    "default-src 'self'; "
    "script-src 'self' 'unsafe-inline' https://cdnjs.cloudflare.com; "
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; "
    "font-src 'self' https://fonts.gstatic.com; "
    "img-src 'self' data: https://cdn.jsdelivr.net; "
    "connect-src 'none'; object-src 'none'; form-action 'none'; base-uri 'self'"
)


class PreviewHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def send_html(self, source, status=200, preview=False):
        encoded = source.encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(encoded)))
        self.send_header("Cache-Control", "no-store")
        if preview:
            self.send_header("Content-Security-Policy", PREVIEW_CSP)
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(encoded)

    def serve_preview(self):
        route = urlsplit(self.path).path
        if route == "/test/dashboard.html":
            source = (ROOT / "index.html").read_text(encoding="utf-8")
            if source.count(SDK_TAG) != 1:
                self.send_html("Preview stopped: expected one Supabase SDK script tag.", 500)
                return True
            source = source.replace("<head>", '<head>\n<base href="/">', 1)
            source = source.replace(SDK_TAG, MOCK_TAGS, 1)
            source = source.replace("<title>Health OS</title>", "<title>Health OS · sample-data preview</title>", 1)
            self.send_html(source, preview=True)
            return True
        if route in ("/test/mobile.html", "/test/desktop.html"):
            mobile = route.endswith("mobile.html")
            width, height = (390, 844) if mobile else (1280, 900)
            label = "Mobile 390 × 844" if mobile else "Desktop 1280 × 900"
            self.send_html(f'''<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>{html.escape(label)} preview</title>
<style>body{{margin:0;background:#080a0b;color:#c8c8c8;font:13px system-ui;text-align:center}}
p{{margin:14px}}a{{color:#efa411;margin:0 12px}}iframe{{width:{width}px;height:{height}px;max-width:none;border:1px solid #333;border-radius:18px;display:block;margin:0 auto 20px}}
</style></head><body><p>{html.escape(label)} · synthetic sample data
<a href="/test/mobile.html">Mobile</a><a href="/test/desktop.html">Desktop</a>
<a href="/test/dashboard.html">Open app</a></p>
<iframe title="Health OS {html.escape(label)} preview" src="/test/dashboard.html"></iframe></body></html>''')
            return True
        return False

    def do_GET(self):
        if not self.serve_preview():
            super().do_GET()

    def do_HEAD(self):
        if not self.serve_preview():
            super().do_HEAD()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8765)
    options = parser.parse_args()
    print(f"Sample-data preview: http://{options.host}:{options.port}/test/dashboard.html", flush=True)
    ThreadingHTTPServer((options.host, options.port), PreviewHandler).serve_forever()

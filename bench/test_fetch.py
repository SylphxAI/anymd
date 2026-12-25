"""Loopback HTTP tests for corpus mirror selection, gzip decode, retries, and SHA-256 enforcement.

Run with python3 -m unittest discover -s bench -p test_fetch.py.
"""

from contextlib import contextmanager
import contextlib
import gzip
import hashlib
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import io
import json
import socket
import struct
import tempfile
import threading
import unittest
from pathlib import Path
from unittest.mock import patch

import fetch


@contextmanager
def loopback_mirror(handler):
    """Serve corpus mirror URLs over a real 127.0.0.1:0 HTTP server."""
    hits = []

    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            hits.append((self.path, self.headers.get("User-Agent")))
            result = handler(self.path, len(hits))
            if result == "RESET":
                self.connection.setsockopt(
                    socket.SOL_SOCKET, socket.SO_LINGER, struct.pack("ii", 1, 0)
                )
                self.connection.close()
                return
            status, body, headers = result
            self.send_response(status)
            self.send_header("Content-Length", str(len(body)))
            for name, value in headers.items():
                self.send_header(name, value)
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, format, *args):
            return

    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        yield f"http://127.0.0.1:{server.server_port}", hits
    finally:
        server.shutdown()
        server.server_close()
        thread.join(timeout=5)


class FetchTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.here = self.root / "bench"
        self.here.mkdir()
        (self.here / "files").mkdir()
        self.out = self.root / "corpus"
        self.out.mkdir()
        self.body = b"pinned benchmark bytes"
        self.doc = {
            "id": "example",
            "file": "example.pdf",
            "sha256": hashlib.sha256(self.body).hexdigest(),
            "url": "https://upstream.invalid/original.pdf",
            "mirror_url": "https://github.com/example/repo/releases/download/corpus-v1/example.pdf",
        }
        self.target = self.out / self.doc["file"]
        self.part = self.out / "example.pdf.part"

    def run_fetch(self):
        (self.here / "corpus.json").write_text(json.dumps({"docs": [self.doc]}))
        with patch.object(fetch, "HERE", self.here), patch.object(
            fetch.sys, "argv", ["fetch.py", str(self.out)]
        ), contextlib.redirect_stdout(io.StringIO()):
            fetch.main()

    def test_verified_cache_needs_no_download(self):
        self.target.write_bytes(self.body)
        with loopback_mirror(lambda _p, _n: (200, self.body, {})) as (base, hits):
            self.doc["mirror_url"] = f"{base}/example.pdf"
            self.run_fetch()
        self.assertEqual(hits, [])

    def test_committed_file_needs_no_download(self):
        (self.here / "files" / self.doc["file"]).write_bytes(self.body)
        with loopback_mirror(lambda _p, _n: (200, self.body, {})) as (base, hits):
            self.doc["mirror_url"] = f"{base}/example.pdf"
            self.run_fetch()
        self.assertEqual(hits, [])
        self.assertEqual(self.target.read_bytes(), self.body)

    def test_mirror_download_replaces_corrupt_cache(self):
        self.target.write_bytes(b"bad cache")
        with loopback_mirror(lambda _p, _n: (200, self.body, {})) as (base, hits):
            self.doc["mirror_url"] = f"{base}/example.pdf"
            self.run_fetch()
        self.assertEqual(hits, [("/example.pdf", fetch.AGENT)])
        self.assertEqual(self.target.read_bytes(), self.body)
        self.assertFalse(self.part.exists())

    def test_corrupt_download_is_rejected(self):
        with loopback_mirror(lambda _p, _n: (200, b"bad", {})) as (base, hits):
            self.doc["mirror_url"] = f"{base}/example.pdf"
            with self.assertRaisesRegex(SystemExit, "checksum mismatch"):
                self.run_fetch()
        self.assertEqual(len(hits), 1)
        self.assertFalse(self.target.exists())
        self.assertFalse(self.part.exists())

    def test_corrupt_committed_file_is_rejected(self):
        (self.here / "files" / self.doc["file"]).write_bytes(b"bad")
        with loopback_mirror(lambda _p, _n: (200, self.body, {})) as (base, hits):
            self.doc["mirror_url"] = f"{base}/example.pdf"
            with self.assertRaisesRegex(SystemExit, "checksum mismatch"):
                self.run_fetch()
        self.assertEqual(hits, [])
        self.assertFalse(self.target.exists())
        self.assertFalse(self.part.exists())

    def test_failed_download_cleans_partial_without_upstream_fallback(self):
        self.target.write_bytes(b"old cache")
        with loopback_mirror(lambda _p, _n: "RESET") as (base, hits), patch.object(
            fetch.time, "sleep"
        ) as sleep, contextlib.redirect_stderr(io.StringIO()):
            self.doc["mirror_url"] = f"{base}/example.pdf"
            with self.assertRaisesRegex(SystemExit, "example:"):
                self.run_fetch()
        self.assertEqual(len(hits), 5)
        self.assertTrue(all(path == "/example.pdf" for path, _ua in hits))
        self.assertEqual(sleep.call_count, 4)
        self.assertEqual(self.target.read_bytes(), b"old cache")
        self.assertFalse(self.part.exists())

    def test_missing_mirror_fails_without_upstream_fallback(self):
        del self.doc["mirror_url"]
        with self.assertRaises(SystemExit):
            self.run_fetch()
        self.assertFalse(self.target.exists())
        self.assertFalse(self.part.exists())

    def test_download_reads_exact_bytes_and_sends_agent(self):
        with loopback_mirror(lambda _p, _n: (200, self.body, {})) as (base, hits):
            fetch.download(f"{base}/example.pdf", self.part)
        self.assertEqual(self.part.read_bytes(), self.body)
        self.assertEqual(hits, [("/example.pdf", fetch.AGENT)])

    def test_gzip_transfer_decodes_before_hashing(self):
        gz = gzip.compress(self.body)
        with loopback_mirror(
            lambda _p, _n: (200, gz, {"Content-Encoding": "gzip"})
        ) as (base, hits):
            fetch.download(f"{base}/example.pdf", self.part)
        self.assertEqual(len(hits), 1)
        self.assertEqual(fetch.sha256(self.part), self.doc["sha256"])

    def test_transport_retries_are_bounded(self):
        with loopback_mirror(
            lambda _p, _n: (503, b"unavailable", {})
        ) as (base, hits), patch.object(
            fetch.time, "sleep"
        ) as sleep, contextlib.redirect_stderr(io.StringIO()):
            with self.assertRaisesRegex(Exception, "503"):
                fetch.download(f"{base}/example.pdf", self.part)
        self.assertEqual(len(hits), 5)
        self.assertEqual(sleep.call_count, 4)
        self.assertFalse(self.part.exists())


class ManifestTests(unittest.TestCase):
    def test_all_mirrors_are_pinned_release_assets(self):
        corpus = json.loads((fetch.HERE / "corpus.json").read_text())
        base = "https://github.com/SylphxAI/anymd/releases/download/agentdocbench-corpus-v1/"
        self.assertEqual(len(corpus["docs"]), 38)
        for doc in corpus["docs"]:
            with self.subTest(doc=doc["id"]):
                self.assertEqual(doc["mirror_url"], base + doc["file"])
                self.assertNotEqual(doc["url"], doc["mirror_url"])
                self.assertEqual(len(doc["sha256"]), 64)
                self.assertTrue(doc["license_evidence"])
                self.assertTrue(doc["attribution"])


if __name__ == "__main__":
    unittest.main()

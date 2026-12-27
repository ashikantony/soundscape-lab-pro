import importlib.util
import json
from pathlib import Path
from http.server import ThreadingHTTPServer
import threading
import unittest
from urllib.request import urlopen, Request
from urllib.error import HTTPError

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("voice_server", ROOT / "backend" / "local-voice-server.py")
server_module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(server_module)


class WebShellTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = ThreadingHTTPServer(("127.0.0.1", 0), server_module.Handler)
        server_module.PORT = cls.server.server_address[1]
        cls.base = f"http://127.0.0.1:{server_module.PORT}"
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()
        cls.thread.join()

    def test_static_shell(self):
        for name in ("theme.css", "shell.js", "icon.svg", "hero-art.svg",
                     "manifest.webmanifest", "sw.js", "icon-192.png", "icon-512.png"):
            with urlopen(f"{self.base}/{name}") as response:
                self.assertEqual(response.status, 200)
                self.assertTrue(response.read())
        manifest = json.loads((ROOT / "web" / "manifest.webmanifest").read_text(encoding="utf-8"))
        self.assertEqual(manifest["display"], "standalone")

    def test_cross_origin_blocked(self):
        request = Request(self.base + "/api/tts/config", headers={"Origin": "https://example.org"})
        with self.assertRaises(HTTPError) as error:
            urlopen(request)
        self.assertEqual(error.exception.code, 403)

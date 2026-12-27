from html.parser import HTMLParser
from pathlib import Path
import re
import unittest

ROOT = Path(__file__).resolve().parents[1]


class IdParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.ids = set()
        self.duplicates = set()

    def handle_starttag(self, tag, attrs):
        ident = dict(attrs).get("id")
        if ident:
            if ident in self.ids:
                self.duplicates.add(ident)
            self.ids.add(ident)


class StudioAssetTests(unittest.TestCase):
    def test_element_references(self):
        parser = IdParser()
        parser.feed((ROOT / "web" / "index.html").read_text(encoding="utf-8-sig"))
        self.assertFalse(parser.duplicates)
        for filename in ("app.js", "voice.js", "audio-tools.js", "shell.js"):
            source = (ROOT / "web" / filename).read_text(encoding="utf-8-sig")
            refs = set(re.findall(r'(?:\$|\bel)\("([A-Za-z][A-Za-z0-9]*)"\)', source))
            self.assertFalse(refs - parser.ids, f"{filename}: missing {refs - parser.ids}")

    def test_studio_script_in_page(self):
        self.assertIn('src="audio-tools.js"', (ROOT / "web" / "index.html").read_text(encoding="utf-8-sig"))

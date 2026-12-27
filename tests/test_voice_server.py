import importlib.util
from pathlib import Path
import unittest

spec = importlib.util.spec_from_file_location(
    "voice_server", Path(__file__).resolve().parents[1] / "backend" / "local-voice-server.py")
server = importlib.util.module_from_spec(spec)
spec.loader.exec_module(server)


class VoiceTests(unittest.TestCase):
    def test_presets(self):
        self.assertEqual(len(server.VOICE_MAP), 54)
        self.assertEqual(server.resolve_voice("af_heart"), ("en-US", "a"))

    def test_blends(self):
        self.assertEqual(server.resolve_voice("af_heart,af_bella"), ("en-US", "a"))
        for invalid in ["unknown", "af_heart,ff_siwis", "af_heart,af_bella,af_sarah"]:
            with self.assertRaises(ValueError):
                server.resolve_voice(invalid)

    def test_rates(self):
        self.assertTrue(all(.5 <= rate <= 2 for rate in server.RATES.values()))


if __name__ == "__main__":
    unittest.main()

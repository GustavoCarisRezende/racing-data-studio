import base64
import importlib.util
import unittest
from pathlib import Path

SPEC = importlib.util.spec_from_file_location("prepare_updater", Path(__file__).parents[1] / "prepare-updater.py")
module = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(module)


class SigningConfigTests(unittest.TestCase):
    def test_signing_is_mandatory_and_the_public_key_is_well_formed(self):
        raw = b"Ed" + bytes(40)
        public = base64.b64encode(b"untrusted comment: fixture\n" + base64.b64encode(raw) + b"\n").decode()
        self.assertEqual(module.validate(public + "\n", True), public)
        with self.assertRaises(ValueError):
            module.validate(public, False)
        for invalid in ("", "path/to/public.key", base64.b64encode(b"invalid").decode()):
            with self.assertRaises(ValueError):
                module.validate(invalid, True)


if __name__ == "__main__":
    unittest.main()

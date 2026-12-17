from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest

REPO_ROOT = Path(__file__).absolute().parents[2]
WXFRACMAP_DIR = REPO_ROOT / "wxFracMap"
if str(WXFRACMAP_DIR) not in sys.path:
    sys.path.insert(0, str(WXFRACMAP_DIR))

import regex  # noqa: E402


class TestRegexUpdater(unittest.TestCase):
    def test_update_real_mstm_inp_copy_and_idempotency(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            inp = Path(tmpdir) / "mstm.inp"
            shutil.copy(WXFRACMAP_DIR / "mstm.inp", inp)

            regex.update_number_spheres(inp, 125)
            first = inp.read_text(encoding="utf-8")
            self.assertIn("number_spheres\n125\n", first)
            self.assertIn("sphere_position_file\npositions.pos\n", first)

            # Idempotent on repeated updates
            regex.update_number_spheres(inp, 125)
            second = inp.read_text(encoding="utf-8")
            self.assertEqual(first, second)

    def test_preserves_crlf_and_handles_whitespace_and_empty_value(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            inp = Path(tmpdir) / "mstm.inp"
            original = "number_spheres  \r\n  \r\noutput_file\r\nresults.dat\r\n"
            with open(inp, "w", encoding="utf-8", newline="") as f:
                f.write(original)

            regex.update_number_spheres(inp, 77)
            with open(inp, "r", encoding="utf-8", newline="") as f:
                updated = f.read()
            self.assertEqual(
                updated,
                "number_spheres  \r\n77\r\noutput_file\r\nresults.dat\r\n",
            )

    def test_eof_without_trailing_newline(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            inp = Path(tmpdir) / "mstm.inp"
            inp.write_text("output_file\nresults.dat\nnumber_spheres\n10", encoding="utf-8")

            regex.update_number_spheres(inp, 300)
            self.assertEqual(
                inp.read_text(encoding="utf-8"),
                "output_file\nresults.dat\nnumber_spheres\n300",
            )

    def test_error_handling_and_cli(self):
        script = WXFRACMAP_DIR / "regex.py"
        with tempfile.TemporaryDirectory() as tmpdir:
            # Missing key leaves file untouched and fails cleanly
            bad_inp = Path(tmpdir) / "bad.inp"
            bad_inp.write_text("output_file\nresults.dat\n", encoding="utf-8")
            with self.assertRaises(ValueError):
                regex.update_number_spheres(bad_inp, 10)
            self.assertEqual(bad_inp.read_text(encoding="utf-8"), "output_file\nresults.dat\n")

            res = subprocess.run(
                [sys.executable, str(script), str(bad_inp), "10"],
                capture_output=True,
                text=True,
            )
            self.assertNotEqual(res.returncode, 0)
            self.assertIn("number_spheres", res.stderr)

            # Invalid sphere count
            good_inp = Path(tmpdir) / "mstm.inp"
            shutil.copy(WXFRACMAP_DIR / "mstm.inp", good_inp)
            for bad_count in ("0", "-5", "abc"):
                res = subprocess.run(
                    [sys.executable, str(script), str(good_inp), bad_count],
                    capture_output=True,
                    text=True,
                )
                self.assertNotEqual(res.returncode, 0)

            # Missing file
            res = subprocess.run(
                [sys.executable, str(script), str(Path(tmpdir) / "missing.inp"), "10"],
                capture_output=True,
                text=True,
            )
            self.assertNotEqual(res.returncode, 0)

            # Valid CLI invocation
            res = subprocess.run(
                [sys.executable, str(script), str(good_inp), "64"],
                capture_output=True,
                text=True,
                check=True,
            )
            self.assertIn("number_spheres\n64\n", good_inp.read_text(encoding="utf-8"))


if __name__ == "__main__":
    unittest.main()

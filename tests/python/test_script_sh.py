from pathlib import Path
import shutil
import stat
import subprocess
import tempfile
import unittest

REPO_ROOT = Path(__file__).absolute().parents[2]
WXFRACMAP_DIR = REPO_ROOT / "wxFracMap"
SCRIPT_SH = WXFRACMAP_DIR / "script.sh"


def _make_executable(path, content):
    path.write_text(content, encoding="utf-8")
    path.chmod(path.stat().st_mode | stat.S_IXUSR)


class TestScriptSh(unittest.TestCase):
    def test_bash_syntax_check(self):
        res = subprocess.run(
            ["bash", "-n", str(SCRIPT_SH)],
            capture_output=True,
            text=True,
        )
        self.assertEqual(res.returncode, 0, msg=res.stderr)

    def test_help_and_argument_validation(self):
        help_res = subprocess.run(
            ["bash", str(SCRIPT_SH), "--help"],
            capture_output=True,
            text=True,
        )
        self.assertEqual(help_res.returncode, 0)
        self.assertIn("Usage:", help_res.stderr)

        for bad_args in (
            [],
            ["1.8"],
            ["1.8", "1.3"],
            ["1.8", "1.3", "0"],
            ["1.8", "1.3", "-5"],
            ["1.8", "1.3", "abc"],
            ["1.8", "1.3", "10", "0"],
            ["1.8", "1.3", "10", "1", "extra"],
        ):
            res = subprocess.run(
                ["bash", str(SCRIPT_SH), *bad_args],
                capture_output=True,
                text=True,
            )
            self.assertNotEqual(res.returncode, 0, msg=f"args={bad_args} unexpectedly succeeded")

    def test_missing_mstm_prints_build_instructions(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            work = Path(tmpdir) / "wxFracMap"
            work.mkdir()
            shutil.copy(SCRIPT_SH, work / "script.sh")
            shutil.copy(WXFRACMAP_DIR / "regex.py", work / "regex.py")
            shutil.copy(WXFRACMAP_DIR / "mstm.inp", work / "mstm.inp")
            _make_executable(work / "fractal", "#!/bin/bash\necho '1. 0. 0. 0. 1. 1.'\n")

            res = subprocess.run(
                ["bash", str(work / "script.sh"), "1.8", "1.3", "10"],
                cwd=work,
                capture_output=True,
                text=True,
            )
            self.assertNotEqual(res.returncode, 0)
            self.assertIn("bazel build //mstm-2.2:mstm.out", res.stderr)

    def test_mocked_pipeline_with_local_and_parent_mstm(self):
        mock_fractal = (
            "#!/bin/bash\n"
            "echo \"1. 0.0 0.0 0.0 1.0 1.0\"\n"
            "echo \"# Df=$1 kf=$2 N=$3\"\n"
        )
        mock_mstm = (
            "#!/bin/bash\n"
            "inp=\"$1\"\n"
            "nsph=$(awk '/^number_spheres$/ {getline; print; exit}' \"$inp\")\n"
            "out=$(awk '/^output_file$/ {getline; print; exit}' \"$inp\")\n"
            "echo \"mock mstm spheres=$nsph\" > \"$out\"\n"
        )

        # Case A: ./mstm.out in current directory
        with tempfile.TemporaryDirectory() as tmpdir:
            work = Path(tmpdir) / "wxFracMap"
            work.mkdir()
            shutil.copy(SCRIPT_SH, work / "script.sh")
            shutil.copy(WXFRACMAP_DIR / "regex.py", work / "regex.py")
            shutil.copy(WXFRACMAP_DIR / "mstm.inp", work / "mstm.inp")
            _make_executable(work / "fractal", mock_fractal)
            _make_executable(work / "mstm.out", mock_mstm)

            res = subprocess.run(
                ["bash", str(work / "script.sh"), "1.82", "1.3", "25"],
                cwd=work,
                capture_output=True,
                text=True,
                check=True,
            )
            self.assertIn("# Df=1.82 kf=1.3 N=25", (work / "positions.pos").read_text())
            self.assertIn("number_spheres\n25\n", (work / "mstm.inp").read_text())
            self.assertEqual(
                (work / "run1" / "0.txt").read_text().strip(),
                "mock mstm spheres=25",
            )
            self.assertIn("Result :", res.stdout)

        # Case B: ../mstm-2.2/mstm.out with 2 runs
        with tempfile.TemporaryDirectory() as tmpdir:
            root = Path(tmpdir)
            work = root / "wxFracMap"
            mstm_dir = root / "mstm-2.2"
            work.mkdir()
            mstm_dir.mkdir()
            shutil.copy(SCRIPT_SH, work / "script.sh")
            shutil.copy(WXFRACMAP_DIR / "regex.py", work / "regex.py")
            shutil.copy(WXFRACMAP_DIR / "mstm.inp", work / "mstm.inp")
            _make_executable(work / "fractal", mock_fractal)
            _make_executable(mstm_dir / "mstm.out", mock_mstm)

            subprocess.run(
                ["bash", str(work / "script.sh"), "1.8", "1.2", "12", "2"],
                cwd=work,
                capture_output=True,
                text=True,
                check=True,
            )
            self.assertEqual(
                (work / "run1" / "0.txt").read_text().strip(),
                "mock mstm spheres=12",
            )
            self.assertEqual(
                (work / "run1" / "1.txt").read_text().strip(),
                "mock mstm spheres=12",
            )


if __name__ == "__main__":
    unittest.main()

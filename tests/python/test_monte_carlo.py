import ast
import contextlib
import io
from math import comb
from pathlib import Path
import random
import subprocess
import sys
import unittest

REPO_ROOT = Path(__file__).absolute().parents[2]
MONTE_CARLO_DIR = REPO_ROOT / "monteCarlo"
if str(MONTE_CARLO_DIR) not in sys.path:
    sys.path.insert(0, str(MONTE_CARLO_DIR))

import newbag  # noqa: E402
import quintets  # noqa: E402
import reactive  # noqa: E402
import singlets  # noqa: E402


def _parse_list_from_stdout(stdout):
    for line in stdout.splitlines():
        line = line.strip()
        if line.startswith("[") and line.endswith("]"):
            return ast.literal_eval(line)
    raise AssertionError(f"Could not find result list in stdout:\n{stdout}")


class TestMonteCarloScripts(unittest.TestCase):
    def test_deterministic_seed_singlets_reactive_quintets(self):
        for mod in (singlets, reactive, quintets):
            r1 = mod.run_simulation(200, rng=random.Random(12345))
            r2 = mod.run_simulation(200, rng=random.Random(12345))
            self.assertEqual(r1, r2)
            self.assertEqual(len(r1), 5)
            for val in r1:
                self.assertGreaterEqual(val, 0.0)
                self.assertLessEqual(val, 100.0)

    def test_cli_execution_and_seed_reproducibility(self):
        for script_name in ("singlets.py", "reactive.py", "quintets.py"):
            script = MONTE_CARLO_DIR / script_name
            p1 = subprocess.run(
                [sys.executable, str(script), "300", "--seed", "99"],
                capture_output=True,
                text=True,
                check=True,
            )
            p2 = subprocess.run(
                [sys.executable, str(script), "300", "--seed", "99"],
                capture_output=True,
                text=True,
                check=True,
            )
            self.assertIn("Q1   Q2   Q3   Q4   Q5", p1.stdout)
            self.assertEqual(
                _parse_list_from_stdout(p1.stdout),
                _parse_list_from_stdout(p2.stdout),
            )

    def test_cli_argument_validation(self):
        for script_name in ("singlets.py", "reactive.py", "quintets.py"):
            script = MONTE_CARLO_DIR / script_name
            for bad_args in ([], ["0"], ["-10"], ["notanint"]):
                res = subprocess.run(
                    [sys.executable, str(script), *bad_args],
                    capture_output=True,
                    text=True,
                )
                self.assertNotEqual(res.returncode, 0)

        # newbag.py validation
        nb = MONTE_CARLO_DIR / "newbag.py"
        for bad_args in (
            ["--trials", "0"],
            ["--pulls", "15"],
            ["--pulls", "22"],
            ["--strategy", "invalid"],
        ):
            res = subprocess.run(
                [sys.executable, str(nb), *bad_args],
                capture_output=True,
                text=True,
            )
            self.assertNotEqual(res.returncode, 0)

    def test_newbag_helpers_and_evaluator(self):
        bag = newbag.fillTheBag()
        self.assertEqual(len(bag), 93)
        copied = newbag.BagCopy(bag)
        self.assertEqual(len(copied), 93)
        for color, count in newbag.TheBagHolds.items():
            self.assertEqual(copied.count(color), count)

        # makekey / unmakekey round-trip (tests Python 3 floor division //=)
        sample_roll = {
            newbag.GREEN: 0,
            newbag.YELLOW: 3,
            newbag.RED: 4,
            newbag.BLUE: 10,
            newbag.WHITE: 2,
            newbag.BLACK: 1,
        }
        key = newbag.makekey(sample_roll)
        decoded, text = newbag.unmakekey(key)
        self.assertEqual(decoded, sample_roll)
        self.assertIn("NO green", text)
        self.assertIn("10 blue", text)

        # Evaluator tie behavior and non-mutation
        ev = newbag.Evaluator()
        tie_dict = {newbag.GREEN: 10, newbag.BLUE: 10}
        snapshot = dict(tie_dict)
        self.assertTrue(ev.QuestionE(tie_dict))
        self.assertFalse(ev.QuestionA(tie_dict))
        self.assertTrue(ev.QuestionB(tie_dict))  # red(0) < blue(10) matches bag (11 < 20)
        self.assertFalse(ev.QuestionB({newbag.RED: 10, newbag.BLUE: 5}))
        self.assertEqual(tie_dict, snapshot)

        # CLI non-interactive execution with --seed
        nb = MONTE_CARLO_DIR / "newbag.py"
        p1 = subprocess.run(
            [
                sys.executable,
                str(nb),
                "--strategy",
                "Reactive1",
                "--pulls",
                "20",
                "--trials",
                "100",
                "--seed",
                "7",
            ],
            capture_output=True,
            text=True,
            check=True,
        )
        p2 = subprocess.run(
            [
                sys.executable,
                str(nb),
                "--strategy",
                "Reactive1",
                "--pulls",
                "20",
                "--trials",
                "100",
                "--seed",
                "7",
            ],
            capture_output=True,
            text=True,
            check=True,
        )
        self.assertIn("Report card for 100 trials using strategy reactive1", p1.stdout)
        # Exclude wall-clock timestamps when checking determinism
        lines1 = [l for l in p1.stdout.splitlines() if "this run at" not in l and "draw number" not in l]
        lines2 = [l for l in p2.stdout.splitlines() if "this run at" not in l and "draw number" not in l]
        self.assertEqual(lines1, lines2)

    def test_statistical_sanity_against_analytical_and_newbag(self):
        # Analytical Q1 and Q5 (with <= tie) for 20-bead singlets (with replacement)
        n_draws = 20
        p_no_w = (91 / 93) ** n_draws
        p_no_k = (92 / 93) ** n_draws
        p_neither = (90 / 93) ** n_draws
        analytical_s_q1 = 100.0 * (1.0 - p_no_w - p_no_k + p_neither)
        p_g = 44 / 93
        # g <= 10 out of 20 draws
        analytical_s_q5 = 100.0 * sum(
            comb(n_draws, k) * (p_g ** k) * ((1.0 - p_g) ** (n_draws - k))
            for k in range(0, 11)
        )

        s_res = singlets.run_simulation(20000, rng=random.Random(2026))
        self.assertAlmostEqual(s_res[0], analytical_s_q1, delta=1.5)
        self.assertAlmostEqual(s_res[4], analytical_s_q5, delta=2.0)

        # Analytical Q1 for quintets (4 draws of 5 without replacement)
        q_no_w = (comb(91, 5) / comb(93, 5)) ** 4
        q_no_k = (comb(92, 5) / comb(93, 5)) ** 4
        q_neither = (comb(90, 5) / comb(93, 5)) ** 4
        analytical_q_q1 = 100.0 * (1.0 - q_no_w - q_no_k + q_neither)

        q_res = quintets.run_simulation(20000, rng=random.Random(2026))
        self.assertAlmostEqual(q_res[0], analytical_q_q1, delta=1.5)

        # Historical q_out1e7.txt used 20 draws (4x5) and strict '<' on Q5,
        # so Q1-Q4 should closely match quintets.py.
        saved_q = _parse_list_from_stdout((MONTE_CARLO_DIR / "q_out1e7.txt").read_text())
        for idx in range(4):
            self.assertAlmostEqual(q_res[idx], saved_q[idx], delta=2.0)

        # Cross-check newbag.py Singles/Quintets/Reactive1 against standalone scripts
        bag = newbag.fillTheBag()
        for strategy_name, mod in (
            ("Singles", singlets),
            ("Quintets", quintets),
            ("Reactive1", reactive),
        ):
            sim = newbag.Simulation(strategy_name, 20)
            with contextlib.redirect_stdout(io.StringIO()):
                scoresheet, _ = sim.Run(5000, random.Random(42), bag)
            nb_pcts = [
                100.0 * scoresheet[q][True] / 5000.0
                for q in ("A", "B", "C", "D", "E")
            ]
            mod_pcts = mod.run_simulation(5000, rng=random.Random(42))
            for idx in range(5):
                self.assertAlmostEqual(
                    nb_pcts[idx],
                    mod_pcts[idx],
                    delta=3.0,
                    msg=f"{strategy_name} Q{idx + 1} mismatch: {nb_pcts[idx]} vs {mod_pcts[idx]}",
                )


if __name__ == "__main__":
    unittest.main()

#!/usr/bin/env python3
"""Generate web-demo/data/presets.json and web-demo/data/mstm_scattering.json.

Reads real thesis fractal presets and runs Bazel-built wxFracMap/fractal and
mstm-2.2/mstm.out (building them if needed) to compute exact random-orientation
MSTM v2.2 electromagnetic scattering curves for three contrasting soot morphologies.
"""

from __future__ import annotations

import json
import math
import pathlib
import subprocess
import sys
import tempfile

REPO_ROOT = pathlib.Path(__file__).resolve().parents[2]
WEB_DATA_DIR = REPO_ROOT / "web-demo" / "data"
FRACTAL_BIN = REPO_ROOT / "bazel-bin" / "wxFracMap" / "fractal"
MSTM_BIN = REPO_ROOT / "bazel-bin" / "mstm-2.2" / "mstm.out"

REFRACTIVE_INDEX_N = 1.95
REFRACTIVE_INDEX_K = 0.79
MONOMER_SIZE_PARAM = 0.35
NUM_ANGLES = 181


def round_compact(val: float, digits: int = 5) -> float:
    rounded = round(float(val), digits)
    return 0.0 if rounded == 0.0 else rounded


def parse_csv_monomers(path: pathlib.Path) -> list[list[float]]:
    monomers: list[list[float]] = []
    for raw in path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or line.startswith("//"):
            continue
        x, y, z = (float(part.strip()) for part in line.split(","))
        monomers.append([round_compact(x), round_compact(y), round_compact(z), 1.0])
    return monomers


def parse_pos_monomers(path: pathlib.Path) -> list[list[float]]:
    monomers: list[list[float]] = []
    for raw in path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or line.startswith("//"):
            continue
        cols = line.split()
        r, x, y, z = (float(cols[0]), float(cols[1]), float(cols[2]), float(cols[3]))
        monomers.append([round_compact(x), round_compact(y), round_compact(z), round_compact(r)])
    return monomers


def build_presets() -> dict:
    preset_specs = [
        {
            "id": "thesis-100",
            "name": "Filamentous Chain (N=100)",
            "category": "Thesis Preset",
            "description": "Open branched soot aggregate generated for Feras Aldahlawi's thesis (Df=1.50, kf=1.00, N=100).",
            "df": 1.5,
            "kf": 1.0,
            "source": "Manual/presentation/fractals/1.5-1.0-100.csv",
            "loader": parse_csv_monomers,
        },
        {
            "id": "thesis-300",
            "name": "DLCA Soot (N=300)",
            "category": "Thesis Preset",
            "description": "Diffusion-limited cluster-cluster soot morphology from thesis presentation (Df=1.82, kf=2.30, N=300).",
            "df": 1.82,
            "kf": 2.3,
            "source": "Manual/presentation/fractals/1.82-2.3-300.csv",
            "loader": parse_csv_monomers,
        },
        {
            "id": "thesis-500",
            "name": "High-kf Soot (N=500)",
            "category": "Thesis Preset",
            "description": "Large 500-monomer thesis aggregate with high prefactor packing (Df=1.28, kf=8.30, N=500).",
            "df": 1.28,
            "kf": 8.3,
            "source": "Manual/presentation/fractals/1.28-8.3-500.csv",
            "loader": parse_csv_monomers,
        },
        {
            "id": "mstm-cube27",
            "name": "MSTM 3×3×3 Cube (N=27)",
            "category": "MSTM Benchmark",
            "description": "Canonical 27-sphere 3×3×3 cubic lattice benchmark shipped with MSTM v2.2.",
            "df": 3.0,
            "kf": 2.19,
            "source": "mstm-2.2/cube27.pos",
            "loader": parse_pos_monomers,
        },
    ]

    presets = []
    for spec in preset_specs:
        src_path = REPO_ROOT / spec["source"]
        if not src_path.is_file():
            raise FileNotFoundError(f"Missing preset source file: {src_path}")
        monomers = spec["loader"](src_path)
        presets.append(
            {
                "id": spec["id"],
                "name": spec["name"],
                "category": spec["category"],
                "description": spec["description"],
                "df": spec["df"],
                "kf": spec["kf"],
                "n": len(monomers),
                "source": spec["source"],
                "monomers": monomers,
            }
        )
    return {"presets": presets}


def ensure_bazel_binaries() -> None:
    if FRACTAL_BIN.is_file() and MSTM_BIN.is_file():
        return
    print("Building //wxFracMap:fractal and //mstm-2.2:mstm.out via Bazel...", file=sys.stderr)
    subprocess.run(
        ["bazel", "build", "//wxFracMap:fractal", "//mstm-2.2:mstm.out"],
        cwd=REPO_ROOT,
        check=True,
    )


def generate_non_overlapping_pos(df: float, kf: float, n: int, start_seed: int = 42) -> tuple[int, str]:
    """Generate a .pos aggregate via wxFracMap/fractal with min pair distance >= 1.9985.

    MSTM v2.2 checks rij / (xi + xj) < 0.999 and hits a legacy Fortran format-string
    error when emitting its overlap warning under gfortran, so we require >= 1.9985.
    """
    for seed in range(start_seed, start_seed + 100):
        res = subprocess.run(
            [str(FRACTAL_BIN), str(df), str(kf), str(n), "--seed", str(seed), "--format", "pos"],
            capture_output=True,
            text=True,
            check=True,
        )
        pts = []
        for line in res.stdout.strip().splitlines():
            cols = line.split()
            pts.append((float(cols[1]), float(cols[2]), float(cols[3])))
        min_d = min(
            math.dist(pts[i], pts[j])
            for i in range(len(pts))
            for j in range(i + 1, len(pts))
        )
        if min_d >= 1.9985:
            return seed, res.stdout
    raise RuntimeError(f"Failed to find non-overlapping seed for Df={df}, kf={kf}, N={n}")


def parse_mstm_output(out_text: str) -> dict:
    lines = out_text.splitlines()
    q_ext = q_abs = q_sca = asym_g = None
    angles_deg: list[float] = []
    s11: list[float] = []

    i = 0
    while i < len(lines):
        line = lines[i]
        if "total ext, abs, scat efficiencies" in line and i + 1 < len(lines):
            vals = [float(v) for v in lines[i + 1].split()]
            q_ext, q_abs, q_sca, asym_g = vals[0], vals[1], vals[2], vals[3]
            i += 2
            continue
        if "theta    s11" in line:
            j = i + 1
            while j < len(lines):
                row = lines[j].strip()
                if not row or row.startswith("scattering"):
                    break
                cols = row.split()
                if len(cols) >= 2:
                    angles_deg.append(round_compact(float(cols[0]), 2))
                    s11.append(float(f"{float(cols[1]):.6g}"))
                j += 1
            break
        i += 1

    if q_ext is None or not angles_deg:
        raise RuntimeError("Failed to parse MSTM output efficiencies or scattering matrix")

    ssa = q_sca / q_ext if q_ext > 0 else 0.0
    return {
        "qExt": round_compact(q_ext, 5),
        "qAbs": round_compact(q_abs, 5),
        "qSca": round_compact(q_sca, 5),
        "ssa": round_compact(ssa, 5),
        "asymmetryG": round_compact(asym_g, 5),
        "anglesDeg": angles_deg,
        "s11": s11,
    }


def run_mstm_for_morphology(run_id: str, label: str, df: float, kf: float, n: int) -> dict:
    seed, pos_text = generate_non_overlapping_pos(df, kf, n, start_seed=42)

    with tempfile.TemporaryDirectory() as tmpdir:
        tmp = pathlib.Path(tmpdir)
        (tmp / "p.pos").write_text(pos_text, encoding="utf-8")
        # Use short relative filenames (<= 30 chars) due to Fortran character*30 :: inputfile
        inp_text = (
            "number_spheres\n"
            f"{n}\n"
            "sphere_position_file\n"
            "p.pos\n"
            "output_file\n"
            "out.dat\n"
            "run_print_file\n"
            "\n"
            "length_scale_factor\n"
            f"{MONOMER_SIZE_PARAM}d0\n"
            "real_ref_index_scale_factor\n"
            f"{REFRACTIVE_INDEX_N}d0\n"
            "imag_ref_index_scale_factor\n"
            f"{REFRACTIVE_INDEX_K}d0\n"
            "mie_epsilon\n"
            "1.d-4\n"
            "translation_epsilon\n"
            "1.d-5\n"
            "solution_epsilon\n"
            "1.d-6\n"
            "max_number_iterations\n"
            "2000\n"
            "fixed_or_random_orientation\n"
            "1\n"
            "calculate_t_matrix\n"
            "1\n"
            "t_matrix_file\n"
            "tmat.dat\n"
            "t_matrix_convergence_epsilon\n"
            "1.d-5\n"
            "number_scattering_angles\n"
            f"{NUM_ANGLES}\n"
            "min_scattering_angle_deg\n"
            "0.d0\n"
            "max_scattering_angle_deg\n"
            "180.d0\n"
            "normalize_scattering_matrix\n"
            "0\n"
            "calculate_near_field\n"
            "0\n"
            "end_of_options\n"
        )
        (tmp / "m.inp").write_text(inp_text, encoding="utf-8")

        subprocess.run(
            [str(MSTM_BIN), "m.inp"],
            cwd=tmpdir,
            capture_output=True,
            text=True,
            check=True,
        )
        out_text = (tmp / "out.dat").read_text(encoding="utf-8")

    parsed = parse_mstm_output(out_text)
    print(
        f"MSTM run '{run_id}' (seed={seed}, Df={df}, kf={kf}, N={n}): "
        f"Qext={parsed['qExt']}, Qabs={parsed['qAbs']}, Qsca={parsed['qSca']}, "
        f"SSA={parsed['ssa']}, g={parsed['asymmetryG']}, angles={len(parsed['anglesDeg'])}"
    )
    return {
        "id": run_id,
        "label": label,
        "df": df,
        "kf": kf,
        "n": n,
        **parsed,
    }


def build_mstm_scattering() -> dict:
    ensure_bazel_binaries()
    runs = [
        run_mstm_for_morphology("filamentous", "Filamentous (Df=1.35)", 1.35, 1.2, 30),
        run_mstm_for_morphology("dlca", "DLCA Soot (Df=1.82)", 1.82, 1.19, 30),
        run_mstm_for_morphology("compact", "Compact Cluster (Df=2.55)", 2.55, 1.3, 30),
    ]
    return {
        "wavelengthNote": "λ = 532 nm visible soot aerosol (random-orientation MSTM v2.2 T-matrix, monomer radius a ≈ 30 nm)",
        "refractiveIndex": {"n": REFRACTIVE_INDEX_N, "k": REFRACTIVE_INDEX_K},
        "monomerSizeParam": MONOMER_SIZE_PARAM,
        "runs": runs,
    }


def main() -> int:
    WEB_DATA_DIR.mkdir(parents=True, exist_ok=True)

    presets_data = build_presets()
    presets_path = WEB_DATA_DIR / "presets.json"
    presets_path.write_text(
        json.dumps(presets_data, separators=(",", ":")) + "\n",
        encoding="utf-8",
    )
    print(
        f"Wrote {presets_path} ({len(presets_data['presets'])} presets, "
        f"{presets_path.stat().st_size / 1024:.1f} KiB)"
    )

    mstm_data = build_mstm_scattering()
    mstm_path = WEB_DATA_DIR / "mstm_scattering.json"
    mstm_path.write_text(
        json.dumps(mstm_data, separators=(",", ":")) + "\n",
        encoding="utf-8",
    )
    print(
        f"Wrote {mstm_path} ({len(mstm_data['runs'])} runs, "
        f"{mstm_path.stat().st_size / 1024:.1f} KiB)"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

# Fractal Aggregate Simulation & Electromagnetic Scattering (`fractalsimulation`)

A modernized, Linux-ready research toolkit coupling **3D fractal aggregate generation & morphology analysis** (**FracMAP / `wxFracMap`**) with **exact multiple-sphere electromagnetic scattering** (**MSTM v2.2**), an interactive **3D raylib viewer** (**`viewer/`**), and **companion Monte Carlo probability simulations** (**`monteCarlo/`**).

Originally assembled for **Feras Aldahlawi's** 2011–2012 undergraduate physics thesis work at Seattle University (building on the Desert Research Institute / University of Nevada, Reno **FracMAP** package by M. Garro, S. Chancellor, R. K. Chakrabarty, H. Moosmüller, and C. M. Herald, and **MSTM v2.2** by D. W. Mackowski and M. I. Mishchenko), the codebase has been audited and modernized with a unified **Bazel 9 (Bzlmod)** build (`g++`/C++17, hermetic Python 3.13, raylib 5.5, and hermetic `gfortran`) and comprehensive automated tests.

---

## Table of Contents

1. [Introduction & The Physics Problem](#introduction--the-physics-problem)
2. [How Everything Fits Together](#how-everything-fits-together)
3. [Repository Map](#repository-map)
4. [Quick Start & Building on Linux](#quick-start--building-on-linux)
5. [Running the Test Suite](#running-the-test-suite)
6. [Prior Work, Attributions & References](#prior-work-attributions--references)
7. [Notes on Legacy Thesis Files & Modernization](#notes-on-legacy-thesis-files--modernization)

---

## Introduction & The Physics Problem

### What is a fractal aggregate?

When fuel burns incompletely—in diesel engines, wildfires, candles, or industrial furnaces—it produces **soot** and other **combustion aerosols**. Under an electron microscope, a soot particle does not look like a solid sphere or a smooth droplet. Instead, it is a wispy, branched cluster built out of tens to thousands of tiny, nearly identical primary spheres (**monomers**) stuck together at point contacts.

Because these clusters have self-similar, branched structure across scales, they follow the **statistical fractal scaling law** (Forrest & Witten, 1979; Sorensen, 2001):

$$N = k_f \left(\frac{R_g}{a}\right)^{D_f}$$

where:
- **$N$** is the number of primary spherical monomers in the aggregate.
- **$a$** is the primary monomer radius (normalized to $a = 1.0$ in FracMAP's internal coordinates).
- **$R_g$** is the **radius of gyration**, the root-mean-square distance of the monomers from the aggregate's center of mass:
  $$R_g = \sqrt{\frac{1}{N}\sum_{i=1}^{N} \|\mathbf{r}_i - \mathbf{r}_{\text{cm}}\|^2}$$
  It measures how spatially spread out the cluster is.
- **$D_f$** is the **fractal dimension** ($1.0 \le D_f \le 3.0$):
  - $D_f \approx 1.0$: nearly straight, chain-like filaments.
  - $D_f \approx 1.8$: open, lacy clusters typical of diffusion-limited cluster-cluster aggregation (DLCA) soot.
  - $D_f \to 3.0$: dense, tightly packed, ball-like clusters.
- **$k_f$** is the **fractal prefactor** ($k_f > 0$), which captures local packing density and lacunarity (how tightly monomers cluster around the center for a given $D_f$).

### Why morphology matters for optics & climate

Atmospheric soot (black carbon) is one of the strongest light-absorbing aerosols in Earth's atmosphere, affecting radiative forcing, climate modeling, visibility, and remote sensing. If a radiative-transfer model simplifies a fluffy fractal aggregate into a single **volume-equivalent sphere** (Mie theory), it gets the optical properties wrong—often substantially—because:
- Light interacts with all monomers simultaneously (**multiple electromagnetic scattering** and near-field coupling between neighboring monomers).
- Open, low-$D_f$ chains expose more surface area and scatter/absorb differently than compact high-$D_f$ clusters of the exact same mass.
- The **angular scattering phase function** and **structure factor $S(q)$** encode the 3D spatial arrangement of the monomers.

### The 3D-vs-2D micrograph problem

In experiments, researchers rarely observe the true 3D coordinates of a soot particle directly. Instead, particles land on a collection grid and are imaged as flat **2D projections** (TEM/SEM micrographs):
- **Surface settling**: Aggregates tend to rest in mechanically **stable orientations** (touching a flat substrate on a 3-monomer convex-hull facet whose center of mass projects inside the facet) rather than uniformly random 3D orientations.
- **Projection & overlap**: Monomers behind one another overlap in 2D, hiding part of the true monomer count $N$ behind an apparent projected count $N_{\text{proj}}$.
- **Dimension bias**: Estimating fractal dimension from a 2D silhouette (using box-counting, perimeter-grid, or Sorensen perimeter methods) can differ systematically from the true 3D $D_f$.

### Why this repository couples FracMAP and MSTM

Answering *"How does 3D soot morphology govern both 2D microscope measurements and 3D light scattering?"* requires two complementary engines:

1. **Aggregate generation & morphology (`wxFracMap/fractal`, `batchimage`)**: Uses a tunable Monte Carlo monomer-by-monomer growth algorithm (`CreateFractal` / `AddNewMonomer` / `MonteCarlo`) that places non-overlapping point-contacting spheres so that at every step $i$, the growing cluster tracks the target $R_g(i) = a (i / k_f)^{1/D_f}$. It also computes the 3D **structure factor $S(q)$**, rotates aggregates into stable resting facets (or random orientations), and measures 2D projected micrograph properties.
2. **Exact electromagnetic scattering (`mstm-2.2/mstm.out`)**: **MSTM** (*Multiple Sphere T-Matrix*, Mackowski & Mishchenko, 1996, 2011) solves Maxwell's equations for arbitrary clusters of non-overlapping spheres by expanding incident and scattered fields in Vector Spherical Wave Functions (VSWFs). Given the 3D sphere positions from FracMAP, MSTM computes extinction, absorption, and scattering efficiencies, asymmetry parameters, fixed- or random-orientation Mueller scattering matrices, and near-field electric field maps.

---

## How Everything Fits Together

```mermaid
flowchart LR
    Params["Parameters: Df, kf, N"] --> Frac["wxFracMap/fractal (C++17)"]
    Frac -->|"--format pos (default)"| Pos["positions.pos (MSTM sphere coords)"]
    Frac -->|"--format csv"| Csv["aggregate.csv (x,y,z)"]
    Frac -->|"--structure-factor"| Sq["qspace.csv (log q, log S(q))"]
    Frac -->|"--micrograph [--trials N]"| Micro["2D Micrograph CSV (stable/random)"]

    ImgTxt["ImageJ binary matrix"] --> Batch["wxFracMap/batchimage"]
    Batch --> BatchOut["2D Df, Rg, Lmax, width"]

    Pos --> Viewer["viewer/fractal-viewer (raylib 3D)"]
    Csv --> Viewer
    Frac -.->|"--generate Df kf N"| Viewer

    Pos --> Pipe["wxFracMap/script.sh"]
    Pipe -->|"regex.py updates number_spheres"| Inp["wxFracMap/mstm.inp"]
    Inp --> Mstm["mstm-2.2/mstm.out (Fortran 90)"]
    Pos --> Mstm
    Mstm --> Out["results.dat / wxFracMap/run1/*.txt"]

    MC["monteCarlo/*.py (Python 3)"] -.->|"Standalone Physics class demos"| MCOut["Marble-bag probabilities"]
```

### Typical End-to-End Workflows

1. **Generate & visualize a 3D aggregate**: Build `wxFracMap/fractal` and `viewer/fractal-viewer`, then inspect generated `.pos`/`.csv` files or sample aggregates in `Manual/presentation/fractals/` interactively in 3D.
2. **Analyze 3D structure factor & 2D projections**: Run `wxFracMap/fractal` with `--structure-factor` or `--micrograph` (or analyze an external binary image matrix with `wxFracMap/batchimage`).
3. **Run coupled FracMAP -> MSTM light-scattering sweeps**: Build `mstm-2.2/mstm.out` with `gfortran`, configure optical parameters (refractive index, wavelengths/size parameters, scattering angles) in `wxFracMap/mstm.inp`, and run `wxFracMap/script.sh <Df> <kf> <N> [num_runs]`.
4. **Run companion probability simulations**: Execute the Python 3 scripts in `monteCarlo/` (`singlets.py`, `reactive.py`, `quintets.py`, `newbag.py`) from Dr. Jeffery Brown's Fall 2010 physics class.

---

## Repository Map

```text
.
├── README.md                          # This guide
├── MODULE.bazel                       # Bazel 9 (Bzlmod) dependencies, Python, gfortran & raylib 5.5
├── BUILD.bazel                        # Root convenience aliases (:fractal, :batchimage, :fractal-viewer, :mstm)
├── .bazelrc                           # Bazel C++17, Bzlmod, and --config=opt settings
├── .bazelversion                      # Pinned Bazel version (9.3.3)
├── .gitignore                         # Ignores /bazel-*, user.bazelrc, *.o, *.mod, runtime files, etc.
├── manual.pdf                         # Legacy root duplicate of Manual/manual.pdf (identical)
│
├── third_party/                       # Third-party Bazel build definitions
│   ├── BUILD.bazel
│   └── raylib.BUILD                   # Bazel build rules for raylib 5.5
│
├── wxFracMap/                         # C++17 FracMAP generator, morphology analyzer & pipeline
│   ├── BUILD.bazel                    # Bazel targets: fracmap_core, fractal, batchimage, regex, script
│   ├── main.cpp                       # CLI & interactive menu entrypoint for `fractal`
│   ├── fractal.h, fractal.cpp         # Tunable Monte Carlo 3D aggregate generator (Df, kf, N)
│   ├── 3dstructure.cpp                # 3D structure factor S(q) via radial/angular sampling
│   ├── orientation.cpp                # 3D convex-hull stable facet settling & random rotation
│   ├── micrograph.h, micrograph.cpp   # 2D rasterized projection, area, perimeter, Lmax, width, 2D Rg
│   ├── boxcountDf.cpp                 # 2D mass ball-counting, mass grid, & perimeter box-counting Df
│   ├── sorensenDf.cpp                 # Sorensen 2D perimeter fractal dimension algorithm
│   ├── imagejComp.cpp                 # Standalone `batchimage` analyzer for ImageJ text matrices
│   ├── Vector_2.h/.cpp, Vector_3.h/.cpp, LinRegression.h, settings.h
│   ├── script.sh                      # Bash automation: fractal -> regex.py -> mstm.out -> run1/
│   ├── regex.py                       # Updates `number_spheres` in mstm.inp safely
│   ├── mstm.inp, msinput.inp          # MSTM configuration files
│   ├── positions.pos, qspace.csv, results.dat, test.dat, ran200fvp5.pos, run1/
│   ├── README.txt, unix_fractal.1     # Original 2007–2008 FracMap notes & unmodified man template
│   └── unix_fractal.xcodeproj/, unix_fractal_final.sln, unix_fractal_final.vcproj
│
├── mstm-2.2/                          # Canonical MSTM v2.2 Fortran-90 electromagnetic scattering solver
│   ├── BUILD.bazel                    # Bazel targets: mstm.out (hermetic gfortran), mstm_mpi, mstm_smoke_test
│   ├── mstm-main-v2.2.f90             # Standard MSTM v2.2 main program
│   ├── mstm-generic-main-v2.2.f90     # Customizable main program template
│   ├── mstm-modules-v2.2.f90          # Core VSWF, translation, T-matrix, & solver modules
│   ├── mstm-intrinsics.f90            # Standard Fortran 95/2003 timing & CLI arg wrappers
│   ├── mpidefs-serial.f90             # Serial stub implementation of MPI layer
│   ├── mpidefs-parallel.f90           # MPI parallel implementation
│   ├── mstm_smoke_test.sh             # Bazel smoke test for mstm.out
│   ├── mstm.inp                       # Default MSTM v2.2 input file
│   ├── cube27.pos, cyl3000fvp5.pos, cylslab3000.pos   # Sample sphere-ensemble geometries
│   ├── mstm-manual-2011-v2.2.pdf      # Official MSTM v2.2 user manual (45 pages)
│   └── mstm_gallery.pdf               # Sample near-field |E|^2 and E-field visualizations
│
├── viewer/                            # Modern Linux C++17 + raylib 3D fractal aggregate viewer
│   ├── BUILD.bazel                    # Bazel targets: fractal_loader, fractal-viewer, fractal_loader_test
│   ├── fractal_loader.h/.cpp          # Pure C++17 parser (.pos, .csv, x y z) & Rg/COM statistics
│   ├── main.cpp                       # Interactive raylib 3D shaded-sphere viewer & PNG screenshotter
│   └── tests/fractal_loader_test.cpp  # Unit tests for parser & math accuracy
│
├── tests/                             # Automated test suites
│   ├── cpp/
│   │   ├── BUILD.bazel                # Bazel cc_test: fracmap_test
│   │   └── test_main.cpp              # C++ unit & integration tests
│   └── python/                        # Python stdlib `unittest` suite
│       ├── BUILD.bazel                # Bazel py_test targets
│       ├── test_monte_carlo.py        # Tests singlets, reactive, quintets, and newbag
│       ├── test_regex.py              # Tests regex.py MSTM input rewriting & edge cases
│       └── test_script_sh.py          # Tests script.sh CLI validation & mocked pipeline run
│
├── monteCarlo/                        # Companion Python 3 physics class Monte Carlo simulations
│   ├── BUILD.bazel                    # Bazel py_binary & py_library targets
│   ├── singlets.py                    # 20 independent single draws with replacement
│   ├── reactive.py                    # 20 draws with reactive green-marble depletion (up to 4)
│   ├── quintets.py                    # 4 draws of 5-marble samples without replacement per grab
│   ├── newbag.py                      # Dr. Jeffery Brown's object-oriented reference simulator
│   └── q_out1e*.txt, r_out1e7.txt, s_out1e7.txt   # Preserved historical 2010 benchmark outputs
│
└── Manual/                            # Original thesis documentation & seminar artifacts
    ├── BUILD.bazel                    # Exports sample fractal fixtures for Bazel tests
    ├── manual.pdf                     # Canonical 2012 setup guide (Feras Aldahlawi)
    └── presentation/
        ├── fractal seminar.ppt        # 14-slide seminar presentation (flowcharts, equations, bash)
        └── fractals/                  # Sample outputs: 1.5-1.0-100, 1.82-2.3-300, 1.28-8.3-500, 1.90-2.3-5000
```

---

## Quick Start & Building on Linux

### Prerequisites

- **Bazel**: `bazel` / `bazelisk` (pinned to Bazel `9.3.3` via `.bazelversion`)
- **C++17 host toolchain**: `g++` or `clang++` (C++17 support)
- **Hermetic toolchains (managed automatically by Bazel)**: Python `3.13` (`rules_python`), `raylib` `5.5` (`http_archive`), and `gfortran` (`gcc_toolchain`) — no manual `pip`, `cmake`, or `gfortran` installation is required for standard builds and tests.
- **raylib 3D Viewer system libraries**: OpenGL and X11 development headers/libraries (`libgl1-mesa-dev`, `libx11-dev`). Use `xvfb-run` if rendering screenshots on a headless server without an active `DISPLAY`.
- **Optional MPI build**: `mpif90` (OpenMPI / MPICH) if building the manual `//mstm-2.2:mstm_mpi` target.

Build everything in the repository at once (or pass `--config=opt` for optimized `-O2` builds):

```bash
bazel build //...
bazel build --config=opt //...
```

---

### 1. Building & Running `wxFracMap/fractal` and `wxFracMap/batchimage`

Compile both C++17 tools (built with `-std=c++17 -Wall -Wextra -Wpedantic`):

```bash
bazel build //wxFracMap:fractal //wxFracMap:batchimage
# Or via root aliases:
bazel build //:fractal //:batchimage
```

#### Generating Fractals & Analyzing Morphology (`wxFracMap/fractal`)

By default, `bazel run //wxFracMap:fractal -- <Df> <kf> <N>` prints MSTM-formatted sphere positions (`1.   x   y   z   1.   1.`) to stdout so it plugs directly into `positions.pos` and MSTM:

```bash
# Default MSTM .pos output to stdout (Df in [1.0, 3.0], kf > 0, integer N > 0)
bazel run //wxFracMap:fractal -- 1.82 2.3 300 > positions.pos

# Shorthand using default Df=1.82, kf=1.19
bazel run //wxFracMap:fractal -- 300

# Deterministic CSV output with fixed PRNG seed
bazel run //wxFracMap:fractal -- 1.82 2.3 300 --seed 42 --format csv > aggregate.csv

# Compute 3D structure factor S(q) -> qspace.csv (columns: Qcount, Qval, Angsum in log space)
bazel run //wxFracMap:fractal -- 1.82 2.3 300 --seed 42 --structure-factor qspace.csv > positions.pos

# Run 2D micrograph projection analysis (25 stable-facet orientations by default)
bazel run //wxFracMap:fractal -- 1.82 2.3 300 --seed 42 --micrograph micrograph.csv

# Customize trial count or use unsettled random orientations instead of stable facets
bazel run //wxFracMap:fractal -- 1.82 2.3 300 --micrograph micrograph.csv --trials 50 --unstable

# Launch the legacy interactive menu or view full CLI help
bazel run //wxFracMap:fractal -- --menu
bazel run //wxFracMap:fractal -- --help
```

| Flag | Description |
| :--- | :--- |
| `<Df> <kf> <N>` | Fractal dimension (`1.0`–`3.0`), prefactor (`> 0`), and monomer count (`> 0`) |
| `<N>` | Single-argument shorthand using default `Df=1.82`, `kf=1.19` |
| `--seed <uint>` | Deterministic PRNG seed |
| `--format <pos\|csv>` | `pos` (`1.   x   y   z   1.   1.`, default) or `csv` (`x,y,z`) |
| `--structure-factor <file>` | Compute 3D structure factor $S(q)$ and write to `<file>` |
| `--micrograph <file>` | Run 2D micrograph projection & fractal dimension analysis and write CSV to `<file>` |
| `--trials <N>` | Number of micrograph orientation trials (default: `25`) |
| `--unstable` | Use random unsettled 3D orientations instead of resting on stable convex-hull facets |
| `--menu` | Launch interactive terminal menu |
| `-h`, `--help` | Show CLI usage and exit |

#### Analyzing External ImageJ Binary Matrices (`wxFracMap/batchimage`)

`batchimage` reads a whitespace-delimited 2D image matrix (e.g., exported from ImageJ, where `0` marks an occupied aggregate pixel) and prints projected area, perimeter, $L_{\max}$, width, four 2D fractal dimension estimates (mass ball-counting, mass grid, perimeter grid, and Sorensen perimeter) with $R^2$ values, and 2D $R_g$:

```bash
bazel run //wxFracMap:batchimage -- /path/to/image_matrix_file.txt
```

---

### 2. Building & Running the 3D Raylib Viewer (`viewer/`)

Build with Bazel (automatically fetches and compiles raylib 5.5):

```bash
bazel build //viewer:fractal-viewer
```

#### Viewing Aggregates

`fractal-viewer` reads MSTM `.pos` files, `x,y,z` `.csv` files, and whitespace-separated `x y z` files, displaying shaded 3D spheres along with monomer count $N$, center of mass, and radius of gyration $R_g$:

```bash
# Visualize a sample thesis aggregate
bazel run //viewer:fractal-viewer -- --file Manual/presentation/fractals/1.82-2.3-300.csv

# Visualize an MSTM .pos file
bazel run //viewer:fractal-viewer -- --file wxFracMap/positions.pos

# Generate a fresh aggregate on the fly using wxFracMap/fractal and view it immediately
bazel run //viewer:fractal-viewer -- --generate 1.8 2.3 100

# Render a single PNG screenshot and exit (use `xvfb-run -a` if no DISPLAY is available)
xvfb-run -a bazel run //viewer:fractal-viewer -- --file Manual/presentation/fractals/1.82-2.3-300.csv --screenshot /tmp/fractal-300.png
```

#### Interactive Viewer Controls

| Control | Action |
| :--- | :--- |
| Left-drag / `WASD` / Arrows | Orbit camera around aggregate |
| Right-drag | Pan camera target |
| Mouse wheel / `Q` / `E` | Zoom in / out |
| `R` | Reset camera view |
| `Space` | Toggle auto-rotation |
| `C` | Cycle monomer color mode |
| `B` | Toggle $R_g$ reference sphere overlay |
| `G` | Toggle reference grid and coordinate axes |
| `S` | Save PNG screenshot |
| `H` | Toggle HUD overlay |
| `Esc` | Quit |

---

### 3. Building & Running MSTM v2.2 (`mstm-2.2/`)

Build the Fortran-90 Multiple Sphere T-Matrix solver using Bazel's hermetic `gfortran` toolchain (`static_libgfortran` enabled):

```bash
# Serial build -> bazel-bin/mstm-2.2/mstm.out
bazel build //mstm-2.2:mstm.out

# Optional MPI parallel build (requires system mpif90) -> bazel-bin/mstm-2.2/mstm-mpi.out
bazel build //mstm-2.2:mstm_mpi
```

Run MSTM directly on an input file (see `mstm-2.2/mstm-manual-2011-v2.2.pdf` for all input keywords):

```bash
cd mstm-2.2
../bazel-bin/mstm-2.2/mstm.out mstm.inp
```

---

### 4. Running the FracMAP -> MSTM Automation Pipeline

`//wxFracMap:script` (`wxFracMap/script.sh`) automates aggregate generation, updates `number_spheres` in `wxFracMap/mstm.inp` via `regex.py`, invokes `mstm.out`, and copies the resulting MSTM output into `wxFracMap/run1/<i>.txt`:

```bash
# Run the automated pipeline inside wxFracMap/ via Bazel
(cd wxFracMap && bazel run //wxFracMap:script -- <Df> <kf> <N> [num_runs])
# Example: 3 runs of 50-monomer aggregates with Df=1.82, kf=2.3
(cd wxFracMap && bazel run //wxFracMap:script -- 1.82 2.3 50 3)
```

You can also invoke `regex.py` standalone via Bazel to update `number_spheres` in any MSTM `.inp` file:

```bash
bazel run //wxFracMap:regex -- "$PWD/wxFracMap/mstm.inp" 50
```

---

### 5. Running the Companion Python 3 `monteCarlo/` Scripts

These scripts simulate drawing 20 colored marbles per trial from a 93-marble bag (`44` green, `20` blue, `15` yellow, `11` red, `2` white, `1` black) and report probabilities for five comparison questions (`Q1`–`Q5`):

```bash
# 20 independent draws with replacement
bazel run //monteCarlo:singlets -- 10000 --seed 42

# 20 draws with reactive green depletion (removes up to 4 drawn green marbles per trial)
bazel run //monteCarlo:reactive -- 10000 --seed 42

# 4 grabs of 5 marbles without replacement per grab (20 total)
bazel run //monteCarlo:quintets -- 10000 --seed 42

# Dr. Jeffery Brown's reference object-oriented simulator (non-interactive or interactive)
bazel run //monteCarlo:newbag -- --strategy Quintets --pulls 20 --trials 10000 --seed 42
bazel run //monteCarlo:newbag   # interactive prompt
```

---

## Running the Test Suite

Run all automated tests (C++ core & CLI integration, raylib viewer loader, MSTM Fortran smoke test, Python `monteCarlo`/`regex.py`/`script.sh` suites) via Bazel:

```bash
bazel test //...
```

Or run individual test targets:

```bash
bazel test //tests/cpp:fracmap_test
bazel test //viewer:fractal_loader_test
bazel test //mstm-2.2:mstm_smoke_test
bazel test //tests/python:test_monte_carlo //tests/python:test_regex //tests/python:test_script_sh
```

---

## Prior Work, Attributions & References

### Scientific Literature

1. **Forrest, S. R., & Witten, T. A., Jr. (1979).** *Long-range correlations in smoke-particle aggregates.* Journal of Physics A: Mathematical and General, 12(5), L109–L117. https://doi.org/10.1088/0305-4470/12/5/008
2. **Köylü, Ü. Ö., Faeth, G. M., Farias, T. L., & Carvalho, M. G. (1995).** *Fractal and projected structure properties of soot aggregates.* Combustion and Flame, 100(4), 621–633. https://doi.org/10.1016/0010-2180(94)00147-K
3. **Mackowski, D. W., & Mishchenko, M. I. (1996).** *Calculation of the T matrix and the scattering matrix for ensembles of spheres.* Journal of the Optical Society of America A, 13(11), 2266–2278. https://doi.org/10.1364/JOSAA.13.002266
4. **Brasil, A. M., Farias, T. L., & Carvalho, M. G. (1999).** *A recipe for image characterization of fractal-like aggregates.* Journal of Aerosol Science, 30(10), 1379–1389. https://doi.org/10.1016/S0021-8502(99)00026-9
5. **Filippov, A. V., Zurita, M., & Rosner, D. E. (2000).** *Fractal-like aggregates: relation between morphology and physical properties.* Journal of Colloid and Interface Science, 229(1), 261–273. https://doi.org/10.1006/jcis.2000.7027
6. **Sorensen, C. M. (2001).** *Light scattering by fractal aggregates: A review.* Aerosol Science and Technology, 35(2), 648–687. https://doi.org/10.1080/02786820117868
7. **Chakrabarty, R. K., Garro, M. A., Moosmüller, H., & Herald, C. M. (2009).** *FracMAP: A graphical user-interactive package for performing simulation and orientation-specific morphology analysis of fractal-like aerosol agglomerates.* Computer Physics Communications, 180(8), 1376–1381. https://doi.org/10.1016/j.cpc.2009.01.026
8. **Chakrabarty, R. K., Garro, M. A., Garro, B. A., Chancellor, S., Moosmüller, H., & Herald, C. M. (2011).** *Simulation of aggregates with point-contacting monomers in the cluster–dilute regime. Part 2: Comparison of two- and three-dimensional structural properties as a function of fractal dimension.* Aerosol Science and Technology, 45(8), 893–898. https://doi.org/10.1080/02786826.2011.568022
9. **Mackowski, D. W., & Mishchenko, M. I. (2011).** *A multiple sphere T-matrix Fortran code for use on parallel computer clusters.* Journal of Quantitative Spectroscopy & Radiative Transfer, 112(13), 2182–2192. https://doi.org/10.1016/j.jqsrt.2011.02.019

### Software & Thesis Authors

- **FracMAP (`wxFracMap/`)**: Originally authored by **Mark A. Garro** (September 2007) and **Shammah Chancellor** (2009, University of Nevada, Reno / Desert Research Institute) under **Rajan K. Chakrabarty**, **Hans Moosmüller**, and **Christopher M. Herald**; CLI and MSTM pipeline adaptations by **Feras Aldahlawi** (July 2011, Seattle University).
- **MSTM v2.2 (`mstm-2.2/`)**: Authored by **Daniel W. Mackowski** (Auburn University) and **Michael I. Mishchenko** (NASA GISS), January–November 2011.
- **Monte Carlo Simulations (`monteCarlo/`)**: Reference implementation `newbag.py` authored by **Dr. Jeffery Brown** (Fall 2010 Physics class, Seattle University); `singlets.py`, `reactive.py`, and `quintets.py` authored by **Feras Aldahlawi**.

---

## Notes on Legacy Thesis Files & Modernization

### Legacy Thesis Artifacts

- **`Manual/manual.pdf` vs. `manual.pdf`**: `Manual/manual.pdf` is the canonical copy of Feras Aldahlawi's March 22, 2012 setup guide (*Setting Up FracMap and Mishchenko's T-matrix Code*). The root `manual.pdf` is a byte-for-byte duplicate preserved from the original repository layout.
- **`Manual/presentation/fractal seminar.ppt`**: 14-slide seminar deck illustrating the FracMAP flowcharts (`CreateFractal`, `AddNewMonomer`, `NewRandomMonomer`, `MonteCarlo`, `calcRg`), sample aggregates, MSTM 1996 equations, and Bash automation.
- **`Manual/presentation/fractals/`**: Contains four reference fractal aggregates (`1.5-1.0-100`, `1.82-2.3-300`, `1.28-8.3-500`, and `1.90-2.3-5000`). Within each parameter set, the `.csv` and `.txt` files hold identical `x,y,z` coordinate data, paired with `.jpg` renders (`100.jpg`, `300.jpg`, `500.jpg`, `5000.jpg`).
- **`wxFracMap/unix_fractal.1`**: An unmodified FreeBSD/Darwin `mdoc(7)` man-page template leftover from the 2008 macOS Xcode project.
- **`monteCarlo/*_out*.txt`**: Historical 2010 benchmark outputs preserved untouched for reference (`s_out1e7.txt` and `r_out1e7.txt` reflect the original 19-draw off-by-one loop and strict `<` Q5 comparison, and `s_out1e7.txt` omitted the `100*` percentage multiplier).

### Summary of Modernization Improvements

- **Unified Bazel 9 (Bzlmod) build system**: Replaced the separate Makefiles (`wxFracMap/Makefile`, `mstm-2.2/Makefile`) and `viewer/CMakeLists.txt` with `MODULE.bazel`, `.bazelrc`, `.bazelversion`, `third_party/raylib.BUILD`, and per-package `BUILD.bazel` files providing a single `bazel build //...` and `bazel test //...` workflow with hermetic Python 3.13 (`rules_python`) and `gfortran` (`gcc_toolchain`).
- **C++17 core (`wxFracMap/`, `tests/cpp/`)**: Cleaned up all compiler warnings (`-Wall -Wextra -Wpedantic`), fixed mathematical/geometric/memory bugs (`LinRegression` stale cache & $R^2$ vs. Pearson $r$, `VectorToMatrix` anti-parallel inversion bug, 3D `tri_area` resolution, `3dstructure.cpp` $S(q)$ normalization precedence, `orientation.cpp` convex-hull facet traversal typo, `micrograph.cpp` boundary scan & bounds checks, `imagejComp.cpp` validation, and `main.cpp` CLI flags & buffer safety), retired the redundant broken root `mainnew.cpp` (whose batch micrograph capability is now exposed via `wxFracMap/fractal --micrograph --trials`), and added `.gitignore` while removing tracked build/IDE/temp artifacts.
- **MSTM & Automation (`mstm-2.2/`, `wxFracMap/script.sh`, `wxFracMap/regex.py`)**: Deduplicated MSTM v2.2 files out of `wxFracMap/` so `mstm-2.2/` is the single canonical source, updated `mstm-intrinsics.f90` to standard Fortran 95/2003 intrinsics, added `mstm-2.2/mstm_smoke_test.sh` and Bazel serial/MPI targets, hardened `regex.py` and `script.sh` with strict validation and dynamic `output_file` lookup, and added `tests/python/`.
- **Monte Carlo (`monteCarlo/`)**: Ported all four scripts to Python 3, added `--seed` and non-interactive CLI options, fixed the off-by-one `range(0, 19)` -> `range(20)` draw count in `singlets.py` and `reactive.py`, and aligned Q5 tie handling (`<=`) with `newbag.py`.
- **3D Visualization (`viewer/`)**: Added a cross-distro Linux C++17 + raylib 5.5 interactive 3D sphere renderer with orbital camera, $R_g$ overlay, `--generate` integration, headless-friendly `--screenshot`, and unit tests.

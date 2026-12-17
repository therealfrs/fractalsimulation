#!/bin/bash
set -euo pipefail

usage() {
  cat >&2 <<'EOF'
Usage: ./script.sh <Df> <kf> <N> [num_runs]

Runs the fractal -> MSTM pipeline:
  1. Generates an N-monomer aggregate via ./fractal <Df> <kf> <N> > positions.pos
  2. Updates number_spheres in mstm.inp via regex.py
  3. Runs mstm.out on mstm.inp and saves the output to run1/<i>.txt
EOF
}

if [ "${1:-}" = "-h" ] || [ "${1:-}" = "--help" ]; then
  usage
  exit 0
fi

if [ "$#" -lt 3 ] || [ "$#" -gt 4 ]; then
  echo "Error: expected 3 or 4 arguments (<Df> <kf> <N> [num_runs]), got $#." >&2
  usage
  exit 1
fi

df="$1"
kf="$2"
num_spheres="$3"
num_runs="${4:-1}"

if ! [[ "$num_spheres" =~ ^[1-9][0-9]*$ ]]; then
  echo "Error: <N> must be a positive integer, got '$num_spheres'." >&2
  exit 1
fi

if ! [[ "$num_runs" =~ ^[1-9][0-9]*$ ]]; then
  echo "Error: [num_runs] must be a positive integer, got '$num_runs'." >&2
  exit 1
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

if [ -n "${BUILD_WORKING_DIRECTORY:-}" ] && [ -d "${BUILD_WORKING_DIRECTORY}" ]; then
  cd "${BUILD_WORKING_DIRECTORY}"
fi

if [ -x "./fractal" ]; then
  FRACTAL_BIN="./fractal"
elif [ -x "${SCRIPT_DIR}/fractal" ]; then
  FRACTAL_BIN="${SCRIPT_DIR}/fractal"
elif [ -x "../bazel-bin/wxFracMap/fractal" ]; then
  FRACTAL_BIN="../bazel-bin/wxFracMap/fractal"
elif [ -x "${SCRIPT_DIR}/../bazel-bin/wxFracMap/fractal" ]; then
  FRACTAL_BIN="${SCRIPT_DIR}/../bazel-bin/wxFracMap/fractal"
else
  echo "Error: fractal executable not found (checked ./fractal, ${SCRIPT_DIR}/fractal, and bazel-bin)." >&2
  echo "Build it first with: bazel build //wxFracMap:fractal" >&2
  exit 1
fi

if [ -f "./regex.py" ]; then
  REGEX_PY="./regex.py"
else
  REGEX_PY="${SCRIPT_DIR}/regex.py"
fi

if [ ! -f "mstm.inp" ]; then
  echo "Error: mstm.inp not found in current directory ($(pwd))." >&2
  exit 1
fi

if [ -x "./mstm.out" ]; then
  MSTM_BIN="./mstm.out"
elif [ -x "../mstm-2.2/mstm.out" ]; then
  MSTM_BIN="../mstm-2.2/mstm.out"
elif [ -x "${SCRIPT_DIR}/../mstm-2.2/mstm.out" ]; then
  MSTM_BIN="${SCRIPT_DIR}/../mstm-2.2/mstm.out"
elif [ -x "../bazel-bin/mstm-2.2/mstm.out" ]; then
  MSTM_BIN="../bazel-bin/mstm-2.2/mstm.out"
elif [ -x "${SCRIPT_DIR}/../bazel-bin/mstm-2.2/mstm.out" ]; then
  MSTM_BIN="${SCRIPT_DIR}/../bazel-bin/mstm-2.2/mstm.out"
else
  echo "Error: mstm.out not found (checked ./mstm.out, ../mstm-2.2/mstm.out, and bazel-bin)." >&2
  echo "Build MSTM first with: bazel build //mstm-2.2:mstm.out" >&2
  exit 1
fi

mkdir -p run1

i=0
while [ "$i" -lt "$num_runs" ]; do
  "$FRACTAL_BIN" "$df" "$kf" "$num_spheres" > positions.pos
  cat positions.pos
  python3 "$REGEX_PY" mstm.inp "$num_spheres"
  "$MSTM_BIN" mstm.inp

  output_file="$(awk '/^[[:space:]]*output_file[[:space:]]*\r?$/ {getline; gsub(/\r/, ""); gsub(/^[[:space:]]+|[[:space:]]+$/, ""); print; exit}' mstm.inp)"
  if [ -z "$output_file" ]; then
    output_file="results.dat"
  fi
  if [ ! -f "$output_file" ]; then
    echo "Error: expected MSTM output file '$output_file' was not produced." >&2
    exit 1
  fi

  echo "Result :"
  cp "$output_file" "run1/${i}.txt"
  i=$((i + 1))
done

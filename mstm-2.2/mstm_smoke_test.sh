#!/bin/bash
set -euo pipefail

MSTM_ABS="$(cd "$(dirname "$MSTM_BIN")" && pwd)/$(basename "$MSTM_BIN")"
cd "$TEST_TMPDIR"

cat > spheres.pos <<'EOF'
1.0  0.0  0.0  0.0  1.0  1.0
1.0  2.0  0.0  0.0  1.0  1.0
EOF

cat > smoke.inp <<'EOF'
number_spheres
2
sphere_position_file
spheres.pos
output_file
smoke_out.dat
run_print_file

length_scale_factor
1.0d0
real_ref_index_scale_factor
1.4d0
imag_ref_index_scale_factor
0.1d0
mie_epsilon
1.d-4
translation_epsilon
1.d-5
solution_epsilon
1.d-6
max_number_iterations
1000
fixed_or_random_orientation
0
number_scattering_angles
19
min_scattering_angle_deg
0.d0
max_scattering_angle_deg
180.d0
calculate_scattering_coefficients
1
calculate_near_field
0
calculate_t_matrix
0
end_of_options
EOF

"$MSTM_ABS" smoke.inp

if [ ! -s smoke_out.dat ]; then
  echo "Error: smoke_out.dat was not created or is empty" >&2
  exit 1
fi

if ! grep -q "total ext, abs, scat" smoke_out.dat; then
  echo "Error: smoke_out.dat missing expected MSTM efficiency output" >&2
  cat smoke_out.dat >&2
  exit 1
fi

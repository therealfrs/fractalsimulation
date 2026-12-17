#include <cassert>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <fstream>
#include <iostream>
#include <sstream>
#include <string>
#include <vector>

#include <sys/wait.h>
#include <unistd.h>

#include "LinRegression.h"
#include "Vector_2.h"
#include "Vector_3.h"
#include "fractal.h"
#include "micrograph.h"
#include "settings.h"

using namespace std;

namespace {

int g_tests_run = 0;
int g_tests_failed = 0;

#define CHECK(cond)                                                               \
  do {                                                                            \
    if (!(cond)) {                                                                \
      cerr << "FAIL at " << __FILE__ << ":" << __LINE__ << ": " #cond << '\n';    \
      return false;                                                               \
    }                                                                             \
  } while (0)

#define CHECK_NEAR(a, b, tol)                                                     \
  do {                                                                            \
    double _va = static_cast<double>(a);                                          \
    double _vb = static_cast<double>(b);                                          \
    if (!std::isfinite(_va) || !std::isfinite(_vb) || std::fabs(_va - _vb) > (tol)) { \
      cerr << "FAIL at " << __FILE__ << ":" << __LINE__ << ": " #a " (" << _va    \
           << ") != " #b " (" << _vb << ") within " << (tol) << '\n';             \
      return false;                                                               \
    }                                                                             \
  } while (0)

void run_test(const char *name, bool (*fn)())
{
  g_tests_run++;
  if (fn()) {
    cout << "[PASS] " << name << '\n';
  } else {
    g_tests_failed++;
    cout << "[FAIL] " << name << '\n';
  }
}

struct CmdResult {
  int exit_code;
  string stdout_text;
};

CmdResult run_cmd(const string &cmd)
{
  CmdResult res{-1, ""};
  FILE *pipe = popen(cmd.c_str(), "r");
  if (!pipe) return res;
  char buf[4096];
  while (fgets(buf, sizeof(buf), pipe) != NULL) {
    res.stdout_text += buf;
  }
  int status = pclose(pipe);
  if (WIFEXITED(status)) {
    res.exit_code = WEXITSTATUS(status);
  }
  return res;
}

string temp_dir()
{
  const char *env = std::getenv("TEST_TMPDIR");
  if (env != NULL && *env != '\0') {
    return string(env);
  }
  return "/tmp";
}

string resolve_bin(const char *env_var, const char *runfiles_rel, const char *local_fallback)
{
  const char *env = std::getenv(env_var);
  if (env != NULL && *env != '\0') {
    return string(env);
  }
  if (::access(runfiles_rel, X_OK) == 0) {
    return string(runfiles_rel);
  }
  return string(local_fallback);
}

string shell_quote(const string &s)
{
  string out = "'";
  for (std::size_t i = 0; i < s.size(); i++) {
    if (s[i] == '\'') {
      out += "'\\''";
    } else {
      out += s[i];
    }
  }
  out += "'";
  return out;
}

vector<string> split_lines(const string &s)
{
  vector<string> lines;
  istringstream iss(s);
  string line;
  while (getline(iss, line)) {
    if (!line.empty()) {
      lines.push_back(line);
    }
  }
  return lines;
}

double matrix_det3(const double m[9])
{
  return m[0] * (m[4] * m[8] - m[5] * m[7])
       - m[1] * (m[3] * m[8] - m[5] * m[6])
       + m[2] * (m[3] * m[7] - m[4] * m[6]);
}

Vector_3 mat_mul(const double m[9], const Vector_3 &v)
{
  return Vector_3(m[0] * v.x + m[1] * v.y + m[2] * v.z,
                  m[3] * v.x + m[4] * v.y + m[5] * v.z,
                  m[6] * v.x + m[7] * v.y + m[8] * v.z);
}

bool test_vector2()
{
  Vector_2 a(3.0, 4.0);
  Vector_2 b(1.0, 2.0);
  CHECK_NEAR(a.magnitude(), 5.0, 1e-12);
  CHECK_NEAR(a.distance(b), std::sqrt(8.0), 1e-12);
  CHECK_NEAR(a * b, 11.0, 1e-12);
  CHECK_NEAR(a.X(b), 2.0, 1e-12);

  Vector_2 n = a.normalize();
  CHECK_NEAR(n.magnitude(), 1.0, 1e-12);

  Vector_2 z(0.0, 0.0);
  Vector_2 zn = z.normalize();
  CHECK_NEAR(zn.x, 0.0, 1e-12);
  CHECK_NEAR(zn.y, 0.0, 1e-12);

  Vector_2 c = a + b;
  CHECK(c == Vector_2(4.0, 6.0));
  c /= 0.0; // guarded no-op
  CHECK(c == Vector_2(4.0, 6.0));
  c /= 2.0;
  CHECK(c == Vector_2(2.0, 3.0));
  return true;
}

bool test_vector3_and_rotations()
{
  Vector_3 a(1.0, 2.0, 3.0);
  Vector_3 b(4.0, 5.0, 6.0);
  CHECK_NEAR(a * b, 32.0, 1e-12);
  Vector_3 cross = a.X(b);
  CHECK_NEAR(cross.x, -3.0, 1e-12);
  CHECK_NEAR(cross.y, 6.0, 1e-12);
  CHECK_NEAR(cross.z, -3.0, 1e-12);
  CHECK_NEAR(cross * a, 0.0, 1e-12);
  CHECK_NEAR(cross * b, 0.0, 1e-12);

  Vector_3 zero(0.0, 0.0, 0.0);
  Vector_3 znorm = zero.normalize();
  CHECK(std::isfinite(znorm.x) && znorm == zero);

  // 3D tri_area (non-XY-projected vertical triangle)
  Vector_3 t1(0.0, 0.0, 0.0);
  Vector_3 t2(0.0, 0.0, 4.0);
  Vector_3 t3(0.0, 3.0, 0.0);
  CHECK_NEAR(tri_area(t1, t2, t3), 6.0, 1e-12);

  // VectorToMatrix: parallel (0,0,1), anti-parallel (0,0,-1), and arbitrary vector
  double m[9];
  VectorToMatrix(Vector_3(0.0, 0.0, 1.0), m);
  CHECK_NEAR(matrix_det3(m), 1.0, 1e-12);
  Vector_3 r_up = mat_mul(m, Vector_3(0.0, 0.0, 1.0));
  CHECK_NEAR(r_up.distance(Vector_3(0.0, 0.0, 1.0)), 0.0, 1e-12);

  VectorToMatrix(Vector_3(0.0, 0.0, -1.0), m);
  CHECK_NEAR(matrix_det3(m), 1.0, 1e-12); // Proper rotation (det = +1), not inversion
  Vector_3 r_down = mat_mul(m, Vector_3(0.0, 0.0, -1.0));
  CHECK_NEAR(r_down.distance(Vector_3(0.0, 0.0, 1.0)), 0.0, 1e-12);

  Vector_3 arb = Vector_3(1.0, -2.0, 3.0).normalize();
  VectorToMatrix(arb, m);
  CHECK_NEAR(matrix_det3(m), 1.0, 1e-12);
  Vector_3 r_arb = mat_mul(m, arb);
  CHECK_NEAR(r_arb.distance(Vector_3(0.0, 0.0, 1.0)), 0.0, 1e-12);

  std::srand(12345);
  for (int i = 0; i < 20; i++) {
    Vector_3 rv = RandomVec();
    CHECK_NEAR(rv.magnitude(), 1.0, 1e-10);
  }
  return true;
}

bool test_lin_regression()
{
  // Empty / single-point / constant-y degenerate guards
  LinRegression<double, double> empty_reg;
  CHECK_NEAR(empty_reg.slope(), 0.0, 1e-12);
  CHECK_NEAR(empty_reg.Rsquared(), 0.0, 1e-12);
  CHECK_NEAR(empty_reg.intercept(), 0.0, 1e-12);

  LinRegression<double, double> reg;
  reg.add_x(1.0); reg.add_y(3.0);
  reg.add_x(2.0); reg.add_y(5.0);
  CHECK_NEAR(reg.slope(), 2.0, 1e-12);
  CHECK_NEAR(reg.intercept(), 1.0, 1e-12);
  CHECK_NEAR(reg.Rsquared(), 1.0, 1e-12);

  // Adding another point after regress() must invalidate cache
  reg.add_x(3.0); reg.add_y(7.0);
  CHECK_NEAR(reg.slope(), 2.0, 1e-12);
  CHECK_NEAR(reg.Rsquared(), 1.0, 1e-12);

  // Negative slope must still give positive R^2 = 1.0
  LinRegression<double, double> neg;
  neg.add_x(1.0); neg.add_y(10.0);
  neg.add_x(2.0); neg.add_y(8.0);
  neg.add_x(3.0); neg.add_y(6.0);
  CHECK_NEAR(neg.slope(), -2.0, 1e-12);
  CHECK_NEAR(neg.Rsquared(), 1.0, 1e-12);
  return true;
}

bool test_fractal_generation_and_lifecycle()
{
  // Center constructor initializes _N and _Rmean
  Fractal centered(Vector_3(1.0, 2.0, 3.0));
  CHECK(centered.size() == 1);
  CHECK(centered.cm() == Vector_3(1.0, 2.0, 3.0));
  CHECK_NEAR(centered.Rg(), 0.0, 1e-12);

  // Deterministic generation with fixed seed
  std::srand(42);
  Fractal f1(1.82, 1.19);
  for (int i = 0; i < 40; i++) {
    CHECK(f1.create_monomer());
  }
  CHECK(f1.size() == 40);

  std::srand(42);
  Fractal f2(1.82, 1.19);
  for (int i = 0; i < 40; i++) {
    CHECK(f2.create_monomer());
  }
  CHECK(f2.size() == 40);
  for (unsigned int i = 0; i < f1.size(); i++) {
    CHECK(f1[i] == f2[i]);
  }

  // Verify Rg scaling against theoretical power law: N = kf * (Rg / a)^Df
  double expected_rg = std::pow(40.0 / 1.19, 1.0 / 1.82) * f1.radius();
  CHECK_NEAR(f1.Rg(), expected_rg, 0.25);

  // Verify non-overlap of all monomer pairs (distance >= 2*a - 0.02)
  for (unsigned int i = 0; i < f1.size(); i++) {
    for (unsigned int j = i + 1; j < f1.size(); j++) {
      CHECK(f1[i].distance(f1[j]) >= 2.0 * f1.radius() - 0.02);
    }
  }

  // Verify incremental Rg matches complete recomputation
  double rg_inc = f1.Rg();
  f1.parameter_update_complete();
  CHECK_NEAR(f1.Rg(), rg_inc, 1e-9);

  // Verify clear() resets all accumulated sums cleanly
  f1.clear();
  CHECK(f1.size() == 0);
  CHECK_NEAR(f1.Rg(), 0.0, 1e-12);
  CHECK(f1.cm() == Vector_3(0.0, 0.0, 0.0));
  CHECK(f1.add_monomer(2.0, 0.0, 0.0));
  CHECK(f1.size() == 1);
  CHECK(f1.cm() == Vector_3(2.0, 0.0, 0.0));
  CHECK_NEAR(f1.Rg(), 0.0, 1e-12);

  return true;
}

bool test_structure_factor()
{
  std::srand(77);
  Fractal f(1.82, 1.19);
  for (int i = 0; i < 15; i++) {
    CHECK(f.create_monomer());
  }

  string path = temp_dir() + "/fracmap_test_sf_" + to_string(getpid()) + ".csv";
  {
    ofstream out(path.c_str(), ios::trunc);
    CHECK(out.is_open());
    f.structurec(out);
  }

  ifstream in(path.c_str());
  CHECK(in.is_open());
  string line;
  vector<string> rows;
  while (getline(in, line)) {
    if (!line.empty()) rows.push_back(line);
  }
  std::remove(path.c_str());

  CHECK(rows.size() == 501);
  CHECK(rows[0].find("Qcount") != string::npos);

  // Parse first and last row; verify normalized S(q) -> log(S(q)) <= 0.01 at q_min and decreases
  auto parse_row = [](const string &r, int &idx, double &lq, double &ls) -> bool {
    char c1 = 0, c2 = 0;
    istringstream iss(r);
    return static_cast<bool>(iss >> idx >> c1 >> lq >> c2 >> ls);
  };

  int idx1 = 0, idxN = 0;
  double lq1 = 0.0, ls1 = 0.0, lqN = 0.0, lsN = 0.0;
  CHECK(parse_row(rows[1], idx1, lq1, ls1));
  CHECK(parse_row(rows.back(), idxN, lqN, lsN));
  CHECK(idx1 == 1);
  CHECK(idxN == 500);
  CHECK(std::isfinite(lq1) && std::isfinite(ls1));
  CHECK(std::isfinite(lqN) && std::isfinite(lsN));
  CHECK(ls1 <= 0.01 && ls1 > -1.0);
  CHECK(lsN < ls1);

  return true;
}

bool test_micrograph_and_df_algorithms()
{
  std::srand(99);
  Fractal f(1.82, 1.19);
  for (int i = 0; i < 30; i++) {
    CHECK(f.create_monomer());
  }

  Micrograph m(f);
  CHECK(m.Area() > 0.0);
  CHECK(m.Perimeter() > 0.0);
  CHECK(m.Nproj() > 0.0);
  CHECK(m.Rg() > 0.0);

  double length = 0.0, width = 0.0;
  m.dimensions(length, width);
  CHECK(length > 0.0 && width > 0.0 && length >= width);

  pair<double, double> df_ball = m.Df();
  pair<double, double> df_grid = m.Df_grid();
  pair<double, double> df_perim_grid = m.perimeterDf_grid();
  pair<double, double> df_sorensen = m.perdf();

  auto valid_df_pair = [](const pair<double, double> &p) {
    return std::isfinite(p.first) && std::isfinite(p.second) &&
           p.first > 0.5 && p.first <= 2.5 &&
           p.second >= 0.0 && p.second <= 1.0001;
  };
  CHECK(valid_df_pair(df_ball));
  CHECK(valid_df_pair(df_grid));
  CHECK(valid_df_pair(df_perim_grid));
  CHECK(valid_df_pair(df_sorensen));

  unsigned int bit_w = 0;
  char *bits = m.getBitArray(bit_w);
  CHECK(bits != NULL && bit_w > 0);
  std::free(bits);

  unsigned int bbit_w = 0;
  char *bbits = m.getBoundaryBitArray(bbit_w);
  CHECK(bbits != NULL && bbit_w > 0);
  std::free(bbits);

  // Rectangular matrix test (verifies make_boundary doesn't read out of bounds)
  vector<vector<bool> > rect(20, vector<bool>(50, false));
  for (int r = 4; r < 16; r++) {
    for (int c = 10; c < 40; c++) {
      rect[r][c] = true;
    }
  }
  Micrograph rect_m(rect);
  CHECK_NEAR(rect_m.Area(), 12.0 * 30.0, 1e-12);
  CHECK(rect_m.Perimeter() > 0.0);

  // Empty micrograph guard (must not crash or yield NaN)
  vector<vector<bool> > empty_img;
  Micrograph empty_m(empty_img);
  CHECK_NEAR(empty_m.Area(), 0.0, 1e-12);
  CHECK_NEAR(empty_m.Rg(), 0.0, 1e-12);
  empty_m.dimensions(length, width);
  CHECK_NEAR(length, 0.0, 1e-12);
  CHECK_NEAR(width, 0.0, 1e-12);

  // Small N=2 fractal stabilization must terminate cleanly without hanging
  Fractal tiny(1.82, 1.19);
  tiny.add_monomer(0.0, 0.0, 0.0);
  tiny.add_monomer(2.0, 0.0, 0.0);
  string tiny_path = temp_dir() + "/fracmap_test_tiny_" + to_string(getpid()) + ".csv";
  {
    ofstream out(tiny_path.c_str(), ios::trunc);
    tiny.orient_random(out, 2, true);
  }
  std::remove(tiny_path.c_str());

  return true;
}

bool test_cli_and_batchimage_integration()
{
  const string fractal_cmd = shell_quote(resolve_bin("FRACTAL_BIN", "wxFracMap/fractal", "./fractal"));
  const string batch_cmd = shell_quote(resolve_bin("BATCHIMAGE_BIN", "wxFracMap/batchimage", "./batchimage"));

  // Help flag
  CmdResult help = run_cmd(fractal_cmd + " --help");
  CHECK(help.exit_code == 0);
  CHECK(help.stdout_text.find("--seed") != string::npos);

  // Backward-compatible MSTM .pos output + deterministic --seed
  CmdResult r1 = run_cmd(fractal_cmd + " 1.82 1.19 10 --seed 123");
  CmdResult r2 = run_cmd(fractal_cmd + " 1.82 1.19 10 --seed 123");
  CHECK(r1.exit_code == 0);
  CHECK(r1.stdout_text == r2.stdout_text);
  vector<string> pos_lines = split_lines(r1.stdout_text);
  CHECK(pos_lines.size() == 10);
  {
    istringstream iss(pos_lines[0]);
    double a = 0, x = 0, y = 0, z = 0, b = 0, c = 0;
    CHECK(static_cast<bool>(iss >> a >> x >> y >> z >> b >> c));
    CHECK_NEAR(a, 1.0, 1e-12);
    CHECK_NEAR(b, 1.0, 1e-12);
    CHECK_NEAR(c, 1.0, 1e-12);
  }

  // Single-arg default Df/kf
  CmdResult single = run_cmd(fractal_cmd + " 8 --seed 7");
  CHECK(single.exit_code == 0);
  CHECK(split_lines(single.stdout_text).size() == 8);

  // CSV format
  CmdResult csv = run_cmd(fractal_cmd + " 1.82 1.19 6 --seed 5 --format csv");
  CHECK(csv.exit_code == 0);
  vector<string> csv_lines = split_lines(csv.stdout_text);
  CHECK(csv_lines.size() == 6);
  CHECK(csv_lines[0].find(',') != string::npos);

  // --micrograph with --trials and --unstable
  string mg_path = temp_dir() + "/fracmap_cli_mg_" + to_string(getpid()) + ".csv";
  CmdResult mg = run_cmd(fractal_cmd + " 1.82 1.19 15 --seed 11 --micrograph " + shell_quote(mg_path) + " --trials 3 --unstable");
  CHECK(mg.exit_code == 0);
  {
    ifstream in(mg_path.c_str());
    CHECK(in.is_open());
    string all((istreambuf_iterator<char>(in)), istreambuf_iterator<char>());
    vector<string> mg_lines = split_lines(all);
    CHECK(mg_lines.size() == 4); // header + 3 trials
  }
  std::remove(mg_path.c_str());

  // --structure-factor CLI flag
  string sf_path = temp_dir() + "/fracmap_cli_sf_" + to_string(getpid()) + ".csv";
  CmdResult sf = run_cmd(fractal_cmd + " 1.82 1.19 12 --seed 11 --structure-factor " + shell_quote(sf_path));
  CHECK(sf.exit_code == 0);
  {
    ifstream in(sf_path.c_str());
    CHECK(in.is_open());
    string all((istreambuf_iterator<char>(in)), istreambuf_iterator<char>());
    CHECK(split_lines(all).size() == 501);
  }
  std::remove(sf_path.c_str());

  // CLI error handling (non-zero exit codes)
  CHECK(run_cmd(fractal_cmd + " 2>/dev/null").exit_code != 0);
  CHECK(run_cmd(fractal_cmd + " 0.5 1.19 10 2>/dev/null").exit_code != 0);
  CHECK(run_cmd(fractal_cmd + " 3.5 1.19 10 2>/dev/null").exit_code != 0);
  CHECK(run_cmd(fractal_cmd + " 1.82 0 10 2>/dev/null").exit_code != 0);
  CHECK(run_cmd(fractal_cmd + " 1.82 1.19 0 2>/dev/null").exit_code != 0);
  CHECK(run_cmd(fractal_cmd + " 1.82 abc 10 2>/dev/null").exit_code != 0);
  CHECK(run_cmd(fractal_cmd + " 1.82 1.19 10 --bogus 2>/dev/null").exit_code != 0);
  CHECK(run_cmd(fractal_cmd + " 1.82 1.19 10 --seed 2>/dev/null").exit_code != 0);

  // batchimage integration test
  string mat_path = temp_dir() + "/fracmap_test_mat_" + to_string(getpid()) + ".txt";
  {
    ofstream mat(mat_path.c_str(), ios::trunc);
    for (int r = 0; r < 60; r++) {
      for (int c = 0; c < 60; c++) {
        bool fg = (r >= 10 && r < 50 && c >= 10 && c < 50 && ((r + c) % 2 == 0 || (r >= 20 && r < 40)));
        mat << (fg ? 0 : 255) << (c + 1 < 60 ? " " : "\n");
      }
    }
  }
  CmdResult bi = run_cmd(batch_cmd + " " + shell_quote(mat_path));
  std::remove(mat_path.c_str());
  CHECK(bi.exit_code == 0);
  vector<string> bi_lines = split_lines(bi.stdout_text);
  CHECK(bi_lines.size() == 2);
  CHECK(bi_lines[0].find("Area") != string::npos);

  CHECK(run_cmd(batch_cmd + " 2>/dev/null").exit_code != 0);
  CHECK(run_cmd(batch_cmd + " /nonexistent_matrix_file.txt 2>/dev/null").exit_code != 0);

  return true;
}

} // namespace

int main()
{
  run_test("vector2", test_vector2);
  run_test("vector3_and_rotations", test_vector3_and_rotations);
  run_test("lin_regression", test_lin_regression);
  run_test("fractal_generation_and_lifecycle", test_fractal_generation_and_lifecycle);
  run_test("structure_factor", test_structure_factor);
  run_test("micrograph_and_df_algorithms", test_micrograph_and_df_algorithms);
  run_test("cli_and_batchimage_integration", test_cli_and_batchimage_integration);

  cout << "\nSummary: " << (g_tests_run - g_tests_failed) << "/" << g_tests_run << " passed.\n";
  return g_tests_failed == 0 ? 0 : 1;
}

#include "fractal_loader.h"

#include <cmath>
#include <cstdlib>
#include <filesystem>
#include <iostream>
#include <sstream>
#include <string>
#include <vector>

namespace {

using namespace fractal_viewer;

int g_failures = 0;

void check(bool cond, const std::string& msg, const char* file, int line) {
  if (!cond) {
    ++g_failures;
    std::cerr << "[FAIL] " << file << ":" << line << " - " << msg << "\n";
  }
}

void check_near(double actual, double expected, double tol, const std::string& msg, const char* file, int line) {
  if (std::isnan(actual) || std::fabs(actual - expected) > tol) {
    ++g_failures;
    std::cerr << "[FAIL] " << file << ":" << line << " - " << msg
              << " (actual=" << actual << ", expected=" << expected << ")\n";
  }
}

#define EXPECT_TRUE(cond) check((cond), #cond, __FILE__, __LINE__)
#define EXPECT_FALSE(cond) check(!(cond), "!" #cond, __FILE__, __LINE__)
#define EXPECT_EQ(a, b) check(((a) == (b)), #a " == " #b, __FILE__, __LINE__)
#define EXPECT_NEAR(a, b, tol) check_near((a), (b), (tol), #a " ~= " #b, __FILE__, __LINE__)

std::string resolve_repo_file(const std::string& rel_path) {
  namespace fs = std::filesystem;
  std::vector<fs::path> candidates;
#ifdef FRACTAL_REPO_ROOT
  candidates.emplace_back(fs::path(FRACTAL_REPO_ROOT) / rel_path);
#endif
  candidates.emplace_back(fs::path(rel_path));
  candidates.emplace_back(fs::path("..") / rel_path);
  candidates.emplace_back(fs::path("../..") / rel_path);

  for (const fs::path& p : candidates) {
    if (fs::exists(p)) {
      return p.string();
    }
  }
  return rel_path;
}

void test_pos_format_and_stats() {
  const std::string data =
      "# MSTM sample\n"
      "1.0  0.0  0.0  0.0  1.0  1.0\r\n"
      "1.0  2.0  0.0  0.0  1.0  1.0\n"
      "1.0  0.0  2.0  0.0\n";

  const LoadResult res = parse_aggregate_string(data, "sample.pos");
  EXPECT_TRUE(res.ok);
  EXPECT_EQ(res.aggregate.format, InputFormat::Pos);
  EXPECT_EQ(res.aggregate.monomers.size(), 3U);
  EXPECT_EQ(res.aggregate.stats.count, 3U);

  // COM = (2/3, 2/3, 0)
  EXPECT_NEAR(res.aggregate.stats.center_of_mass.x, 2.0 / 3.0, 1e-12);
  EXPECT_NEAR(res.aggregate.stats.center_of_mass.y, 2.0 / 3.0, 1e-12);
  EXPECT_NEAR(res.aggregate.stats.center_of_mass.z, 0.0, 1e-12);

  // Distances squared from COM:
  // (0,0,0): (2/3)^2 + (2/3)^2 = 8/9
  // (2,0,0): (4/3)^2 + (2/3)^2 = 20/9
  // (0,2,0): (2/3)^2 + (4/3)^2 = 20/9
  // Mean = (48/9)/3 = 16/9 -> Rg = 4/3
  EXPECT_NEAR(res.aggregate.stats.radius_of_gyration, 4.0 / 3.0, 1e-12);
  EXPECT_NEAR(res.aggregate.stats.min_radius, 1.0, 1e-12);
  EXPECT_NEAR(res.aggregate.stats.max_radius, 1.0, 1e-12);
  EXPECT_NEAR(res.aggregate.stats.mean_radius, 1.0, 1e-12);

  // Bbox includes radius=1
  EXPECT_NEAR(res.aggregate.stats.bbox_min.x, -1.0, 1e-12);
  EXPECT_NEAR(res.aggregate.stats.bbox_min.y, -1.0, 1e-12);
  EXPECT_NEAR(res.aggregate.stats.bbox_min.z, -1.0, 1e-12);
  EXPECT_NEAR(res.aggregate.stats.bbox_max.x, 3.0, 1e-12);
  EXPECT_NEAR(res.aggregate.stats.bbox_max.y, 3.0, 1e-12);
  EXPECT_NEAR(res.aggregate.stats.bbox_max.z, 1.0, 1e-12);

  // Max distance from COM to center is sqrt(20)/3, plus r=1.0
  EXPECT_NEAR(res.aggregate.stats.bounding_radius, std::sqrt(20.0) / 3.0 + 1.0, 1e-12);
}

void test_csv_and_xyz_formats() {
  const std::string csv_data =
      "0,0,0\n"
      "2,0,0\n"
      "-2,0,0\n";
  const LoadResult csv_res = parse_aggregate_string(csv_data, "tri.csv");
  EXPECT_TRUE(csv_res.ok);
  EXPECT_EQ(csv_res.aggregate.format, InputFormat::Csv);
  EXPECT_EQ(csv_res.aggregate.stats.count, 3U);
  EXPECT_NEAR(csv_res.aggregate.stats.center_of_mass.x, 0.0, 1e-12);
  EXPECT_NEAR(csv_res.aggregate.stats.radius_of_gyration, std::sqrt(8.0 / 3.0), 1e-12);

  const std::string xyz_data =
      "  1.5   -2.5   3.0 \n"
      " -1.5    2.5  -3.0 \n";
  const LoadResult xyz_res = parse_aggregate_string(xyz_data, "pair.xyz");
  EXPECT_TRUE(xyz_res.ok);
  EXPECT_EQ(xyz_res.aggregate.format, InputFormat::Xyz);
  EXPECT_EQ(xyz_res.aggregate.stats.count, 2U);
  EXPECT_NEAR(xyz_res.aggregate.stats.center_of_mass.x, 0.0, 1e-12);
  EXPECT_NEAR(xyz_res.aggregate.stats.center_of_mass.y, 0.0, 1e-12);
  EXPECT_NEAR(xyz_res.aggregate.stats.center_of_mass.z, 0.0, 1e-12);
  const double expected_rg = std::sqrt(1.5 * 1.5 + 2.5 * 2.5 + 3.0 * 3.0);
  EXPECT_NEAR(xyz_res.aggregate.stats.radius_of_gyration, expected_rg, 1e-12);
}

void test_polydisperse_weighting() {
  // Radius 1 at x=-8, Radius 2 at x=+1 -> weights 1 and 8 -> COM = (-8 + 8)/9 = 0
  const std::string data =
      "1.0 -8.0 0.0 0.0\n"
      "2.0  1.0 0.0 0.0\n";
  const LoadResult res = parse_aggregate_string(data);
  EXPECT_TRUE(res.ok);
  EXPECT_NEAR(res.aggregate.stats.center_of_mass.x, 0.0, 1e-12);
  // Rg^2 = (1 * 64 + 8 * 1) / 9 = 72/9 = 8 -> Rg = sqrt(8)
  EXPECT_NEAR(res.aggregate.stats.radius_of_gyration, std::sqrt(8.0), 1e-12);
  EXPECT_NEAR(res.aggregate.stats.min_radius, 1.0, 1e-12);
  EXPECT_NEAR(res.aggregate.stats.max_radius, 2.0, 1e-12);
  EXPECT_NEAR(res.aggregate.stats.mean_radius, 1.5, 1e-12);
  // Bounding radius = max(|-8|+1, |1|+2) = 9
  EXPECT_NEAR(res.aggregate.stats.bounding_radius, 9.0, 1e-12);
}

void test_scientific_notation_pos() {
  const std::string data =
      "      1. -0.12965E+02 -0.93624E+01 -0.99941E+01\r\n"
      "      1.  0.85070E+01  0.16922E+02 -0.99904E+01\r\n";
  const LoadResult res = parse_aggregate_string(data, "sci.pos");
  EXPECT_TRUE(res.ok);
  EXPECT_EQ(res.aggregate.format, InputFormat::Pos);
  EXPECT_EQ(res.aggregate.stats.count, 2U);
  EXPECT_NEAR(res.aggregate.monomers[0].x, -12.965, 1e-9);
  EXPECT_NEAR(res.aggregate.monomers[1].y, 16.922, 1e-9);
}

void test_malformed_and_empty_inputs() {
  EXPECT_FALSE(parse_aggregate_string("").ok);
  EXPECT_FALSE(parse_aggregate_string("   \n# comment only\n// another\n").ok);
  EXPECT_FALSE(parse_aggregate_string("1.0 2.0\n").ok);
  EXPECT_FALSE(parse_aggregate_string("1.0,2.0,\n").ok);
  EXPECT_FALSE(parse_aggregate_string(",1.0,2.0\n").ok);
  EXPECT_FALSE(parse_aggregate_string("x,y,z\n1,2,3\n").ok);
  EXPECT_FALSE(parse_aggregate_string("1.0 NaN 0.0\n").ok);
  EXPECT_FALSE(parse_aggregate_string("1.0 inf 0.0\n").ok);
  EXPECT_FALSE(parse_aggregate_string("0.0 1.0 2.0 3.0\n").ok);   // zero radius
  EXPECT_FALSE(parse_aggregate_string("-1.0 1.0 2.0 3.0\n").ok);  // negative radius
  EXPECT_FALSE(parse_aggregate_string("0x10 1.0 2.0\n").ok);      // hex literal rejected
  EXPECT_FALSE(parse_aggregate_string("0,0,0\n1.0 0 0 0\n").ok); // mixed formats rejected
  EXPECT_FALSE(load_aggregate_file("/nonexistent/path/to/fractal.pos").ok);
}

void test_real_repo_files() {
  {
    const std::string path = resolve_repo_file("Manual/presentation/fractals/1.5-1.0-100.csv");
    const LoadResult res = load_aggregate_file(path);
    EXPECT_TRUE(res.ok);
    EXPECT_EQ(res.aggregate.format, InputFormat::Csv);
    EXPECT_EQ(res.aggregate.stats.count, 100U);
    EXPECT_TRUE(res.aggregate.stats.radius_of_gyration > 5.0);
    // Theoretical Rg = (N / kf)^(1/Df) = 100^(1/1.5) = 21.544...
    EXPECT_NEAR(res.aggregate.stats.radius_of_gyration, 21.544, 1.0);
  }
  {
    const std::string path = resolve_repo_file("Manual/presentation/fractals/1.82-2.3-300.csv");
    const LoadResult res = load_aggregate_file(path);
    EXPECT_TRUE(res.ok);
    EXPECT_EQ(res.aggregate.format, InputFormat::Csv);
    EXPECT_EQ(res.aggregate.stats.count, 300U);
    EXPECT_TRUE(res.aggregate.stats.radius_of_gyration > 5.0);
  }
  {
    const std::string path = resolve_repo_file("wxFracMap/positions.pos");
    const LoadResult res = load_aggregate_file(path);
    EXPECT_TRUE(res.ok);
    EXPECT_EQ(res.aggregate.format, InputFormat::Pos);
    EXPECT_EQ(res.aggregate.stats.count, 10U);
    EXPECT_NEAR(res.aggregate.stats.min_radius, 1.0, 1e-12);
    EXPECT_NEAR(res.aggregate.stats.max_radius, 1.0, 1e-12);
    EXPECT_TRUE(res.aggregate.stats.radius_of_gyration > 1.0);
  }
  {
    const std::string path = resolve_repo_file("wxFracMap/cube27.pos");
    const LoadResult res = load_aggregate_file(path);
    EXPECT_TRUE(res.ok);
    EXPECT_EQ(res.aggregate.format, InputFormat::Pos);
    EXPECT_EQ(res.aggregate.stats.count, 27U);
    // 3x3x3 symmetric grid at {-2, 0, +2}^3 -> COM ~ (0,0,0)
    EXPECT_NEAR(res.aggregate.stats.center_of_mass.x, 0.0, 1e-4);
    EXPECT_NEAR(res.aggregate.stats.center_of_mass.y, 0.0, 1e-4);
    EXPECT_NEAR(res.aggregate.stats.center_of_mass.z, 0.0, 1e-4);
    // For {-2,0,2}^3: mean(x^2) = (4+0+4)/3 = 8/3 -> Rg = sqrt(3 * 8/3) = sqrt(8)
    EXPECT_NEAR(res.aggregate.stats.radius_of_gyration, std::sqrt(8.0), 1e-4);
  }
}

}  // namespace

int main() {
  test_pos_format_and_stats();
  test_csv_and_xyz_formats();
  test_polydisperse_weighting();
  test_scientific_notation_pos();
  test_malformed_and_empty_inputs();
  test_real_repo_files();

  if (g_failures > 0) {
    std::cerr << g_failures << " test check(s) failed.\n";
    return 1;
  }
  std::cout << "All fractal_loader_test checks passed.\n";
  return 0;
}

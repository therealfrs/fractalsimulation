#ifndef FRACTAL_VIEWER_FRACTAL_LOADER_H
#define FRACTAL_VIEWER_FRACTAL_LOADER_H

#include <cstddef>
#include <iosfwd>
#include <string>
#include <vector>

namespace fractal_viewer {

/// 3D Cartesian coordinate or vector in double precision.
struct Vec3 {
  double x = 0.0;
  double y = 0.0;
  double z = 0.0;
};

/// Single spherical monomer in an aggregate.
struct Monomer {
  double radius = 1.0;
  double x = 0.0;
  double y = 0.0;
  double z = 0.0;
};

/// Detected file format of a loaded aggregate.
enum class InputFormat {
  Unknown,
  Pos,  ///< MSTM .pos format: radius x y z [re_m im_m ...]
  Csv,  ///< Comma-separated: x,y,z
  Xyz,  ///< Whitespace-separated: x y z
};

/// Geometric and morphological summary statistics for an aggregate.
struct AggregateStats {
  std::size_t count = 0;
  Vec3 center_of_mass;       ///< Volume-weighted (r^3) center of mass (equals arithmetic mean for equal radii).
  double radius_of_gyration = 0.0;  ///< Volume-weighted RMS distance of monomer centers from center_of_mass.
  Vec3 bbox_min;             ///< Minimum axis-aligned bounding box corner (including monomer radii).
  Vec3 bbox_max;             ///< Maximum axis-aligned bounding box corner (including monomer radii).
  double bounding_radius = 0.0;     ///< Maximum distance from center_of_mass to any monomer surface (|p - com| + r).
  double min_radius = 0.0;
  double max_radius = 0.0;
  double mean_radius = 0.0;
};

/// Loaded fractal aggregate with monomers, detected format, and derived stats.
struct Aggregate {
  std::vector<Monomer> monomers;
  InputFormat format = InputFormat::Unknown;
  AggregateStats stats;
};

/// Result wrapper returned by aggregate loader entry points.
struct LoadResult {
  bool ok = false;
  Aggregate aggregate;
  std::string error;
};

/// Computes center of mass, radius of gyration, bounding box, and radius stats.
AggregateStats compute_aggregate_stats(const std::vector<Monomer>& monomers);

/// Parses monomer coordinates from an input stream (.pos, .csv, or whitespace x y z).
LoadResult parse_aggregate_stream(std::istream& in, const std::string& source_name = "");

/// Parses monomer coordinates from an in-memory string.
LoadResult parse_aggregate_string(const std::string& content, const std::string& source_name = "");

/// Opens and parses a fractal aggregate file from disk.
LoadResult load_aggregate_file(const std::string& path);

/// Returns a human-readable label for an InputFormat value.
std::string format_name(InputFormat fmt);

}  // namespace fractal_viewer

#endif  // FRACTAL_VIEWER_FRACTAL_LOADER_H

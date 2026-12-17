#include "fractal_loader.h"

#include <algorithm>
#include <cctype>
#include <cerrno>
#include <cmath>
#include <cstdlib>
#include <fstream>
#include <limits>
#include <sstream>

namespace fractal_viewer {
namespace {

std::string trim_copy(const std::string& s) {
  std::size_t start = 0;
  while (start < s.size() && std::isspace(static_cast<unsigned char>(s[start]))) {
    ++start;
  }
  std::size_t end = s.size();
  while (end > start && std::isspace(static_cast<unsigned char>(s[end - 1]))) {
    --end;
  }
  return s.substr(start, end - start);
}

bool split_line_tokens(const std::string& line, std::vector<std::string>& tokens, bool& is_csv) {
  tokens.clear();
  is_csv = (line.find(',') != std::string::npos);

  if (is_csv) {
    std::size_t pos = 0;
    while (pos <= line.size()) {
      std::size_t comma = line.find(',', pos);
      std::string part = (comma == std::string::npos) ? line.substr(pos) : line.substr(pos, comma - pos);
      part = trim_copy(part);
      if (part.empty()) {
        return false;  // Reject trailing/leading/empty CSV fields such as "1,2,"
      }
      tokens.push_back(std::move(part));
      if (comma == std::string::npos) {
        break;
      }
      pos = comma + 1;
    }
    return true;
  }

  std::istringstream iss(line);
  std::string tok;
  while (iss >> tok) {
    tokens.push_back(std::move(tok));
  }
  return !tokens.empty();
}

bool parse_finite_double(const std::string& token, double& out) {
  if (token.empty()) {
    return false;
  }
  // Reject hex float literals like "0x1p0" and non-numeric strings.
  for (unsigned char ch : token) {
    if (!(std::isdigit(ch) || ch == '+' || ch == '-' || ch == '.' || ch == 'e' || ch == 'E')) {
      return false;
    }
  }

  errno = 0;
  char* endptr = nullptr;
  const double value = std::strtod(token.c_str(), &endptr);
  if (endptr == token.c_str() || *endptr != '\0') {
    return false;
  }
  if (errno == ERANGE && !std::isfinite(value)) {
    return false;
  }
  if (!std::isfinite(value)) {
    return false;
  }
  out = value;
  return true;
}

std::string format_error(const std::string& source_name, std::size_t line_no, const std::string& msg) {
  std::ostringstream oss;
  if (!source_name.empty()) {
    oss << source_name;
    if (line_no > 0) {
      oss << ":" << line_no;
    }
    oss << ": ";
  } else if (line_no > 0) {
    oss << "line " << line_no << ": ";
  }
  oss << msg;
  return oss.str();
}

}  // namespace

AggregateStats compute_aggregate_stats(const std::vector<Monomer>& monomers) {
  AggregateStats stats;
  stats.count = monomers.size();
  if (monomers.empty()) {
    return stats;
  }

  double total_weight = 0.0;
  double wx = 0.0;
  double wy = 0.0;
  double wz = 0.0;

  double min_x = std::numeric_limits<double>::infinity();
  double min_y = std::numeric_limits<double>::infinity();
  double min_z = std::numeric_limits<double>::infinity();
  double max_x = -std::numeric_limits<double>::infinity();
  double max_y = -std::numeric_limits<double>::infinity();
  double max_z = -std::numeric_limits<double>::infinity();

  double min_r = std::numeric_limits<double>::infinity();
  double max_r = 0.0;
  double sum_r = 0.0;

  for (const Monomer& m : monomers) {
    const double r = (m.radius > 0.0) ? m.radius : 1.0;
    const double w = r * r * r;
    total_weight += w;
    wx += w * m.x;
    wy += w * m.y;
    wz += w * m.z;

    min_x = std::min(min_x, m.x - r);
    min_y = std::min(min_y, m.y - r);
    min_z = std::min(min_z, m.z - r);
    max_x = std::max(max_x, m.x + r);
    max_y = std::max(max_y, m.y + r);
    max_z = std::max(max_z, m.z + r);

    min_r = std::min(min_r, r);
    max_r = std::max(max_r, r);
    sum_r += r;
  }

  stats.center_of_mass = {wx / total_weight, wy / total_weight, wz / total_weight};
  stats.bbox_min = {min_x, min_y, min_z};
  stats.bbox_max = {max_x, max_y, max_z};
  stats.min_radius = min_r;
  stats.max_radius = max_r;
  stats.mean_radius = sum_r / static_cast<double>(monomers.size());

  double weighted_sq_dist = 0.0;
  double max_surf_dist = 0.0;
  for (const Monomer& m : monomers) {
    const double r = (m.radius > 0.0) ? m.radius : 1.0;
    const double w = r * r * r;
    const double dx = m.x - stats.center_of_mass.x;
    const double dy = m.y - stats.center_of_mass.y;
    const double dz = m.z - stats.center_of_mass.z;
    const double d2 = dx * dx + dy * dy + dz * dz;
    weighted_sq_dist += w * d2;
    max_surf_dist = std::max(max_surf_dist, std::sqrt(d2) + r);
  }

  stats.radius_of_gyration = std::sqrt(weighted_sq_dist / total_weight);
  stats.bounding_radius = max_surf_dist;
  return stats;
}

LoadResult parse_aggregate_stream(std::istream& in, const std::string& source_name) {
  LoadResult result;
  std::string raw_line;
  std::size_t line_no = 0;
  std::vector<std::string> tokens;
  InputFormat detected_format = InputFormat::Unknown;

  while (std::getline(in, raw_line)) {
    ++line_no;
    std::string line = trim_copy(raw_line);
    if (line.empty()) {
      continue;
    }
    if (line[0] == '#' || (line.size() >= 2 && line[0] == '/' && line[1] == '/')) {
      continue;
    }

    bool is_csv = false;
    if (!split_line_tokens(line, tokens, is_csv)) {
      result.error = format_error(source_name, line_no, "malformed delimiter or empty field");
      return result;
    }

    if (tokens.size() < 3) {
      result.error = format_error(
          source_name, line_no,
          "expected at least 3 columns (x y z or radius x y z), got " + std::to_string(tokens.size()));
      return result;
    }

    std::vector<double> values;
    values.reserve(tokens.size());
    for (std::size_t i = 0; i < tokens.size(); ++i) {
      double v = 0.0;
      if (!parse_finite_double(tokens[i], v)) {
        result.error = format_error(source_name, line_no, "invalid numeric value '" + tokens[i] + "'");
        return result;
      }
      values.push_back(v);
    }

    InputFormat line_format = InputFormat::Unknown;
    Monomer m;
    if (values.size() == 3) {
      line_format = is_csv ? InputFormat::Csv : InputFormat::Xyz;
      m.radius = 1.0;
      m.x = values[0];
      m.y = values[1];
      m.z = values[2];
    } else {
      line_format = InputFormat::Pos;
      if (values[0] <= 0.0) {
        result.error = format_error(source_name, line_no, "monomer radius must be positive");
        return result;
      }
      m.radius = values[0];
      m.x = values[1];
      m.y = values[2];
      m.z = values[3];
    }

    if (detected_format == InputFormat::Unknown) {
      detected_format = line_format;
    } else if (detected_format != line_format) {
      result.error = format_error(
          source_name, line_no,
          "inconsistent row format: expected " + format_name(detected_format) +
              " but got " + format_name(line_format));
      return result;
    }

    result.aggregate.monomers.push_back(m);
  }

  if (result.aggregate.monomers.empty()) {
    result.error = format_error(source_name, 0, "no monomers found in input");
    return result;
  }

  result.aggregate.format = detected_format;
  result.aggregate.stats = compute_aggregate_stats(result.aggregate.monomers);
  result.ok = true;
  return result;
}

LoadResult parse_aggregate_string(const std::string& content, const std::string& source_name) {
  std::istringstream iss(content);
  return parse_aggregate_stream(iss, source_name);
}

LoadResult load_aggregate_file(const std::string& path) {
  std::ifstream ifs(path);
  if (!ifs.is_open()) {
    LoadResult result;
    result.error = "unable to open file '" + path + "'";
    return result;
  }
  return parse_aggregate_stream(ifs, path);
}

std::string format_name(InputFormat fmt) {
  switch (fmt) {
    case InputFormat::Pos:
      return "MSTM .pos";
    case InputFormat::Csv:
      return "CSV";
    case InputFormat::Xyz:
      return "XYZ";
    case InputFormat::Unknown:
    default:
      return "Unknown";
  }
}

}  // namespace fractal_viewer

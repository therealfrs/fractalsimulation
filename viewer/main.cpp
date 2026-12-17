#include "fractal_loader.h"

#include "raylib.h"
#if defined(__GNUC__) || defined(__clang__)
#pragma GCC diagnostic push
#pragma GCC diagnostic ignored "-Wmissing-field-initializers"
#endif
#include "raymath.h"
#if defined(__GNUC__) || defined(__clang__)
#pragma GCC diagnostic pop
#endif
#include "rlgl.h"

#include <sys/types.h>
#include <sys/wait.h>
#include <unistd.h>

#include <algorithm>
#include <cerrno>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <filesystem>
#include <iostream>
#include <sstream>
#include <string>
#include <vector>

namespace {

using namespace fractal_viewer;

constexpr int kDefaultWidth = 1280;
constexpr int kDefaultHeight = 800;
constexpr float kCameraFovDeg = 42.0f;

constexpr const char* kSphereVertexShader = R"(
#version 330
in vec3 vertexPosition;
in vec2 vertexTexCoord;
in vec3 vertexNormal;
in vec4 vertexColor;

uniform mat4 mvp;
uniform mat4 matModel;
uniform mat4 matNormal;

out vec3 fragWorldPos;
out vec3 fragNormal;

void main() {
    vec4 worldPos = matModel * vec4(vertexPosition, 1.0);
    fragWorldPos = worldPos.xyz;
    fragNormal = normalize(vec3(matNormal * vec4(vertexNormal, 0.0)));
    gl_Position = mvp * vec4(vertexPosition, 1.0);
}
)";

constexpr const char* kSphereFragmentShader = R"(
#version 330
in vec3 fragWorldPos;
in vec3 fragNormal;

uniform vec4 colDiffuse;
uniform vec3 viewPos;

out vec4 finalColor;

void main() {
    vec3 N = normalize(fragNormal);
    vec3 V = normalize(viewPos - fragWorldPos);

    // Key warm light + cool fill light + hemisphere ambient + subtle Fresnel rim
    vec3 keyDir = normalize(vec3(0.55, 0.80, 0.65));
    vec3 fillDir = normalize(vec3(-0.65, -0.30, -0.55));

    float keyDiff = max(dot(N, keyDir), 0.0);
    float fillDiff = max(dot(N, fillDir), 0.0);

    vec3 halfVec = normalize(keyDir + V);
    float spec = pow(max(dot(N, halfVec), 0.0), 48.0);

    float hemi = 0.5 + 0.5 * N.y;
    vec3 ambient = mix(vec3(0.11, 0.13, 0.18), vec3(0.26, 0.30, 0.38), hemi);

    float rim = pow(1.0 - max(dot(N, V), 0.0), 3.0);

    vec3 baseColor = colDiffuse.rgb;
    vec3 lit = baseColor * (ambient + 0.85 * keyDiff * vec3(1.0, 0.98, 0.94) + 0.25 * fillDiff * vec3(0.65, 0.78, 1.0));
    lit += vec3(0.32, 0.34, 0.38) * spec;
    lit += baseColor * 0.18 * rim;

    finalColor = vec4(clamp(lit, 0.0, 1.0), colDiffuse.a);
}
)";

enum class ColorMode {
  Radial = 0,
  GrowthOrder = 1,
  SootCarbon = 2,
  ElevationY = 3,
  Count = 4
};

const char* color_mode_name(ColorMode mode) {
  switch (mode) {
    case ColorMode::Radial:
      return "Radial (COM)";
    case ColorMode::GrowthOrder:
      return "Growth Order";
    case ColorMode::SootCarbon:
      return "Soot Carbon";
    case ColorMode::ElevationY:
      return "Elevation (Y)";
    default:
      return "Radial (COM)";
  }
}

Color lerp_color(Color a, Color b, float t) {
  t = std::clamp(t, 0.0f, 1.0f);
  return Color{
      static_cast<unsigned char>(a.r + (b.r - a.r) * t),
      static_cast<unsigned char>(a.g + (b.g - a.g) * t),
      static_cast<unsigned char>(a.b + (b.b - a.b) * t),
      255};
}

Color sample_scientific_ramp(float t) {
  t = std::clamp(t, 0.0f, 1.0f);
  const Color stops[] = {
      {45, 115, 220, 255},   // Cobalt blue (core / start)
      {42, 195, 190, 255},   // Cyan-teal
      {242, 190, 66, 255},   // Amber-gold
      {235, 92, 72, 255},    // Warm coral (tips / end)
  };
  const float scaled = t * 3.0f;
  const int idx = std::min(2, static_cast<int>(scaled));
  return lerp_color(stops[idx], stops[idx + 1], scaled - static_cast<float>(idx));
}

Color monomer_color(std::size_t index, std::size_t total, const Monomer& m, const AggregateStats& stats,
                      ColorMode mode) {
  switch (mode) {
    case ColorMode::Radial: {
      const double dx = m.x - stats.center_of_mass.x;
      const double dy = m.y - stats.center_of_mass.y;
      const double dz = m.z - stats.center_of_mass.z;
      const double dist = std::sqrt(dx * dx + dy * dy + dz * dz);
      const double denom = std::max(stats.bounding_radius - stats.mean_radius, 1e-6);
      return sample_scientific_ramp(static_cast<float>(dist / denom));
    }
    case ColorMode::GrowthOrder: {
      const float t = (total > 1) ? static_cast<float>(index) / static_cast<float>(total - 1) : 0.0f;
      return sample_scientific_ramp(t);
    }
    case ColorMode::SootCarbon: {
      const float shade = 0.85f + 0.15f * static_cast<float>((index * 37) % 11) / 10.0f;
      return Color{
          static_cast<unsigned char>(62 * shade),
          static_cast<unsigned char>(66 * shade),
          static_cast<unsigned char>(74 * shade),
          255};
    }
    case ColorMode::ElevationY: {
      const double min_y = stats.bbox_min.y + stats.mean_radius;
      const double max_y = stats.bbox_max.y - stats.mean_radius;
      const double span = std::max(max_y - min_y, 1e-6);
      const float t = static_cast<float>((m.y - min_y) / span);
      return sample_scientific_ramp(t);
    }
    default:
      return SKYBLUE;
  }
}

struct CliOptions {
  bool show_help = false;
  std::string input_file;
  bool generate = false;
  std::string df_arg;
  std::string kf_arg;
  std::string n_arg;
  std::string fractal_bin;
  std::string screenshot_path;
};

void print_usage(const char* argv0) {
  std::cout
      << "3D Fractal Aggregate Viewer (raylib + C++17)\n\n"
      << "Usage:\n"
      << "  " << argv0 << " [--file] <path> [options]\n"
      << "  " << argv0 << " --generate <Df> <kf> <N> [--fractal-bin <path>] [options]\n\n"
      << "Options:\n"
      << "  --file <path>              Load aggregate (.pos, .csv, or whitespace x y z)\n"
      << "  --generate <Df> <kf> <N>   Run fractal generator and visualize its output\n"
      << "  --fractal-bin <path>       Generator executable (default: ../wxFracMap/fractal)\n"
      << "  --screenshot <out.png>     Render 3D scene to PNG, exit 0 without interactive loop\n"
      << "  -h, --help                 Show this help message\n\n"
      << "Interactive Controls:\n"
      << "  Left-Drag / WASD / Arrows  Orbit camera\n"
      << "  Right-Drag                 Pan camera target\n"
      << "  Scroll / Q / E             Zoom in / out\n"
      << "  R                          Reset camera view\n"
      << "  Space                      Toggle auto-rotate\n"
      << "  C                          Cycle color mode\n"
      << "  B                          Toggle Rg sphere overlay\n"
      << "  G                          Toggle reference grid & axes\n"
      << "  S                          Save PNG screenshot\n"
      << "  H                          Toggle HUD overlay\n"
      << "  Esc                        Quit\n";
}

bool parse_cli(int argc, char** argv, CliOptions& opts, std::string& error) {
  for (int i = 1; i < argc; ++i) {
    const std::string arg = argv[i];
    if (arg == "-h" || arg == "--help") {
      opts.show_help = true;
      return true;
    } else if (arg == "--file") {
      if (i + 1 >= argc) {
        error = "--file requires a path argument";
        return false;
      }
      opts.input_file = argv[++i];
    } else if (arg == "--generate") {
      if (i + 3 >= argc) {
        error = "--generate requires 3 arguments: <Df> <kf> <N>";
        return false;
      }
      opts.generate = true;
      opts.df_arg = argv[++i];
      opts.kf_arg = argv[++i];
      opts.n_arg = argv[++i];
    } else if (arg == "--fractal-bin") {
      if (i + 1 >= argc) {
        error = "--fractal-bin requires a path argument";
        return false;
      }
      opts.fractal_bin = argv[++i];
    } else if (arg == "--screenshot") {
      if (i + 1 >= argc) {
        error = "--screenshot requires an output PNG path";
        return false;
      }
      opts.screenshot_path = argv[++i];
    } else if (!arg.empty() && arg[0] == '-') {
      error = "unknown option: " + arg;
      return false;
    } else if (opts.input_file.empty()) {
      opts.input_file = arg;
    } else {
      error = "unexpected positional argument: " + arg;
      return false;
    }
  }

  if (!opts.show_help && !opts.generate && opts.input_file.empty()) {
    error = "specify an input file (--file <path>) or --generate <Df> <kf> <N>";
    return false;
  }
  if (opts.generate && !opts.input_file.empty()) {
    error = "--file and --generate cannot be used together";
    return false;
  }
  return true;
}

std::string resolve_user_path(const std::string& path, bool must_exist) {
  namespace fs = std::filesystem;
  if (path.empty()) {
    return path;
  }
  const fs::path p(path);
  if (p.is_absolute()) {
    return path;
  }
  const char* bwd = std::getenv("BUILD_WORKING_DIRECTORY");
  if (bwd != nullptr && *bwd != '\0') {
    const fs::path candidate = fs::path(bwd) / p;
    std::error_code ec;
    if (!must_exist || fs::exists(candidate, ec)) {
      return candidate.string();
    }
  }
  return path;
}

std::string resolve_fractal_binary(const std::string& explicit_path, const char* argv0) {
  namespace fs = std::filesystem;
  if (!explicit_path.empty()) {
    return resolve_user_path(explicit_path, true);
  }
  std::vector<fs::path> candidates = {
      fs::path("../wxFracMap/fractal"),
      fs::path("wxFracMap/fractal"),
  };
  if (argv0 != nullptr) {
    std::error_code ec;
    fs::path exe_dir = fs::weakly_canonical(argv0, ec).parent_path();
    if (!exe_dir.empty()) {
      candidates.push_back(exe_dir / "../wxFracMap/fractal");
      candidates.push_back(exe_dir / "../../wxFracMap/fractal");
    }
  }
  for (const fs::path& p : candidates) {
    if (fs::exists(p)) {
      return p.string();
    }
  }
  return "../wxFracMap/fractal";
}

bool run_fractal_generator(const std::string& bin_path, const std::string& df, const std::string& kf,
                           const std::string& n, std::string& stdout_data, std::string& error) {
  if (::access(bin_path.c_str(), X_OK) != 0) {
    error = "fractal generator '" + bin_path + "' is missing or not executable: " + std::strerror(errno);
    return false;
  }

  int pipefd[2];
  if (::pipe(pipefd) != 0) {
    error = std::string("pipe() failed: ") + std::strerror(errno);
    return false;
  }

  const pid_t pid = ::fork();
  if (pid < 0) {
    ::close(pipefd[0]);
    ::close(pipefd[1]);
    error = std::string("fork() failed: ") + std::strerror(errno);
    return false;
  }

  if (pid == 0) {
    ::close(pipefd[0]);
    ::dup2(pipefd[1], STDOUT_FILENO);
    ::close(pipefd[1]);

    char* args[] = {
        const_cast<char*>(bin_path.c_str()),
        const_cast<char*>(df.c_str()),
        const_cast<char*>(kf.c_str()),
        const_cast<char*>(n.c_str()),
        nullptr,
    };
    ::execv(bin_path.c_str(), args);
    std::perror("execv");
    _exit(127);
  }

  ::close(pipefd[1]);
  stdout_data.clear();
  char buf[4096];
  ssize_t nread = 0;
  while ((nread = ::read(pipefd[0], buf, sizeof(buf))) > 0) {
    stdout_data.append(buf, static_cast<std::size_t>(nread));
  }
  ::close(pipefd[0]);

  int status = 0;
  if (::waitpid(pid, &status, 0) < 0) {
    error = std::string("waitpid() failed: ") + std::strerror(errno);
    return false;
  }
  if (!WIFEXITED(status) || WEXITSTATUS(status) != 0) {
    error = "fractal generator exited with status " +
            std::to_string(WIFEXITED(status) ? WEXITSTATUS(status) : -1);
    return false;
  }
  return true;
}

struct OrbitCamera {
  Vector3 target{0.0f, 0.0f, 0.0f};
  Vector3 desired_target{0.0f, 0.0f, 0.0f};
  float yaw = 0.65f;
  float desired_yaw = 0.65f;
  float pitch = 0.42f;
  float desired_pitch = 0.42f;
  float distance = 20.0f;
  float desired_distance = 20.0f;
  float default_distance = 20.0f;
  Vector3 default_target{0.0f, 0.0f, 0.0f};

  void reset_to(const AggregateStats& stats) {
    default_target = Vector3{
        static_cast<float>(stats.center_of_mass.x),
        static_cast<float>(stats.center_of_mass.y),
        static_cast<float>(stats.center_of_mass.z),
    };
    const float bound = std::max(static_cast<float>(stats.bounding_radius), 1.5f);
    const float half_fov_rad = (kCameraFovDeg * 0.5f) * DEG2RAD;
    default_distance = (bound / std::sin(half_fov_rad)) * 1.18f;

    target = desired_target = default_target;
    yaw = desired_yaw = 0.65f;
    pitch = desired_pitch = 0.42f;
    distance = desired_distance = default_distance;
  }

  void snap_to_desired() {
    target = desired_target;
    yaw = desired_yaw;
    pitch = desired_pitch;
    distance = desired_distance;
  }

  Camera3D to_raylib_camera() const {
    Camera3D cam{};
    const float cos_p = std::cos(pitch);
    const Vector3 offset{
        distance * cos_p * std::sin(yaw),
        distance * std::sin(pitch),
        distance * cos_p * std::cos(yaw),
    };
    cam.position = Vector3Add(target, offset);
    cam.target = target;
    cam.up = Vector3{0.0f, 1.0f, 0.0f};
    cam.fovy = kCameraFovDeg;
    cam.projection = CAMERA_PERSPECTIVE;
    return cam;
  }

  void update(float dt, bool auto_rotate) {
    const float orbit_speed = 1.6f * dt;
    if (IsKeyDown(KEY_A) || IsKeyDown(KEY_LEFT)) {
      desired_yaw -= orbit_speed;
    }
    if (IsKeyDown(KEY_D) || IsKeyDown(KEY_RIGHT)) {
      desired_yaw += orbit_speed;
    }
    if (IsKeyDown(KEY_W) || IsKeyDown(KEY_UP)) {
      desired_pitch += orbit_speed;
    }
    if (IsKeyDown(KEY_S) || IsKeyDown(KEY_DOWN)) {
      desired_pitch -= orbit_speed;
    }
    if (IsKeyDown(KEY_E) || IsKeyDown(KEY_EQUAL)) {
      desired_distance *= std::pow(0.35f, dt);
    }
    if (IsKeyDown(KEY_Q) || IsKeyDown(KEY_MINUS)) {
      desired_distance *= std::pow(2.5f, dt);
    }

    if (IsMouseButtonDown(MOUSE_BUTTON_LEFT)) {
      const Vector2 delta = GetMouseDelta();
      desired_yaw -= delta.x * 0.0065f;
      desired_pitch += delta.y * 0.0065f;
    }
    if (IsMouseButtonDown(MOUSE_BUTTON_RIGHT) || IsMouseButtonDown(MOUSE_BUTTON_MIDDLE)) {
      const Vector2 delta = GetMouseDelta();
      const Camera3D cam = to_raylib_camera();
      const Vector3 forward = Vector3Normalize(Vector3Subtract(cam.target, cam.position));
      const Vector3 right = Vector3Normalize(Vector3CrossProduct(forward, cam.up));
      const Vector3 up = Vector3CrossProduct(right, forward);
      const float pan_scale = distance * 0.0016f;
      desired_target = Vector3Add(desired_target, Vector3Scale(right, -delta.x * pan_scale));
      desired_target = Vector3Add(desired_target, Vector3Scale(up, delta.y * pan_scale));
    }

    const float wheel = GetMouseWheelMove();
    if (std::fabs(wheel) > 0.0f) {
      desired_distance *= std::pow(0.88f, wheel);
    }

    if (auto_rotate && !IsMouseButtonDown(MOUSE_BUTTON_LEFT)) {
      desired_yaw += 0.45f * dt;
    }

    desired_pitch = std::clamp(desired_pitch, -1.50f, 1.50f);
    desired_distance = std::clamp(desired_distance, std::max(default_distance * 0.06f, 0.5f),
                                  default_distance * 8.0f);

    const float smooth = 1.0f - std::exp(-14.0f * dt);
    yaw += (desired_yaw - yaw) * smooth;
    pitch += (desired_pitch - pitch) * smooth;
    distance += (desired_distance - distance) * smooth;
    target = Vector3Lerp(target, desired_target, smooth);
  }
};

void draw_reference_grid_and_axes(const AggregateStats& stats) {
  const float com_x = static_cast<float>(stats.center_of_mass.x);
  const float com_y = static_cast<float>(stats.center_of_mass.y);
  const float com_z = static_cast<float>(stats.center_of_mass.z);
  const float radius = std::max(static_cast<float>(stats.bounding_radius), 2.0f);

  const float floor_y = static_cast<float>(stats.bbox_min.y) - std::max(0.5f, radius * 0.08f);
  const float half_span = std::ceil(radius * 1.35f);
  float step = 1.0f;
  while (half_span / step > 14.0f) {
    step *= 2.0f;
  }

  const Color minor_col{38, 46, 62, 160};
  const Color major_col{62, 74, 98, 210};

  rlBegin(RL_LINES);
  for (float d = -half_span; d <= half_span + 0.001f; d += step) {
    const bool is_center = std::fabs(d) < step * 0.1f;
    const Color c = is_center ? major_col : minor_col;
    rlColor4ub(c.r, c.g, c.b, c.a);
    rlVertex3f(com_x + d, floor_y, com_z - half_span);
    rlVertex3f(com_x + d, floor_y, com_z + half_span);
    rlVertex3f(com_x - half_span, floor_y, com_z + d);
    rlVertex3f(com_x + half_span, floor_y, com_z + d);
  }
  rlEnd();

  // RGB X/Y/Z axis triad anchored at Center of Mass
  const float axis_len = std::max(static_cast<float>(stats.radius_of_gyration) * 0.85f, 2.0f);
  const Vector3 com{com_x, com_y, com_z};
  DrawLine3D(com, Vector3{com_x + axis_len, com_y, com_z}, Color{235, 85, 85, 220});
  DrawLine3D(com, Vector3{com_x, com_y + axis_len, com_z}, Color{85, 220, 120, 220});
  DrawLine3D(com, Vector3{com_x, com_y, com_z + axis_len}, Color{90, 155, 245, 220});
}

void draw_rg_overlay(const AggregateStats& stats) {
  const float rg = static_cast<float>(stats.radius_of_gyration);
  if (rg <= 1e-4f) {
    return;
  }
  const Vector3 com{
      static_cast<float>(stats.center_of_mass.x),
      static_cast<float>(stats.center_of_mass.y),
      static_cast<float>(stats.center_of_mass.z),
  };

  DrawSphereWires(com, rg, 14, 20, Color{105, 205, 255, 42});
  DrawCircle3D(com, rg, Vector3{1.0f, 0.0f, 0.0f}, 90.0f, Color{110, 215, 255, 165});
  DrawCircle3D(com, rg, Vector3{0.0f, 1.0f, 0.0f}, 0.0f, Color{110, 215, 255, 165});
  DrawCircle3D(com, rg, Vector3{0.0f, 0.0f, 1.0f}, 90.0f, Color{110, 215, 255, 165});
}

void draw_hud(int width, int height, const std::string& source_label, const Aggregate& agg,
              ColorMode color_mode, bool show_rg, bool show_grid, bool auto_rotate,
              const std::string& toast_msg) {
  const AggregateStats& s = agg.stats;

  // Top-left metadata panel
  const Rectangle card{16.0f, 16.0f, 430.0f, 134.0f};
  DrawRectangleRounded(card, 0.08f, 8, Color{14, 18, 28, 212});
  DrawRectangleRoundedLinesEx(card, 0.08f, 8, 1.2f, Color{72, 92, 128, 180});

  DrawText("3D Fractal Aggregate Viewer", 30, 26, 20, Color{236, 242, 252, 255});

  std::string line1 = "Source: " + source_label + "  [" + format_name(agg.format) + "]";
  DrawText(line1.c_str(), 30, 54, 15, Color{165, 195, 235, 255});

  char buf[256];
  std::snprintf(buf, sizeof(buf), "N = %zu    Rg = %.3f    Mean r = %.3f",
                s.count, s.radius_of_gyration, s.mean_radius);
  DrawText(buf, 30, 76, 16, Color{240, 210, 120, 255});

  std::snprintf(buf, sizeof(buf), "COM = (%.2f, %.2f, %.2f)   Bound R = %.2f",
                s.center_of_mass.x, s.center_of_mass.y, s.center_of_mass.z, s.bounding_radius);
  DrawText(buf, 30, 99, 14, Color{186, 196, 214, 255});

  std::snprintf(buf, sizeof(buf), "Color: %s  |  Rg: %s  |  Grid: %s%s",
                color_mode_name(color_mode), show_rg ? "ON" : "OFF", show_grid ? "ON" : "OFF",
                auto_rotate ? "  |  Spin" : "");
  DrawText(buf, 30, 121, 14, Color{135, 210, 240, 255});

  // Bottom controls bar
  const char* controls =
      "Drag: Orbit | Right-Drag: Pan | Scroll: Zoom | WASD/Arrows: Move | R: Reset | Space: Spin | C: Color | B: Rg | G: Grid | S: Save PNG";
  const int ctrl_font = 14;
  const int text_w = MeasureText(controls, ctrl_font);
  const float bar_w = std::min(static_cast<float>(width - 32), static_cast<float>(text_w + 28));
  const Rectangle bar{16.0f, static_cast<float>(height - 44), bar_w, 28.0f};
  DrawRectangleRounded(bar, 0.25f, 6, Color{14, 18, 28, 195});
  DrawRectangleRoundedLinesEx(bar, 0.25f, 6, 1.0f, Color{65, 82, 114, 150});
  DrawText(controls, 28, height - 37, ctrl_font, Color{198, 208, 224, 255});

  if (!toast_msg.empty()) {
    const int tw = MeasureText(toast_msg.c_str(), 15);
    const Rectangle toast{static_cast<float>(width - tw - 44), 16.0f, static_cast<float>(tw + 28), 34.0f};
    DrawRectangleRounded(toast, 0.2f, 6, Color{24, 62, 48, 225});
    DrawRectangleRoundedLinesEx(toast, 0.2f, 6, 1.0f, Color{90, 220, 155, 200});
    DrawText(toast_msg.c_str(), width - tw - 30, 25, 15, Color{220, 255, 235, 255});
  }
}

struct SceneResources {
  Mesh sphere_mesh{};
  Shader shader{};
  Material material{};
  int view_pos_loc = -1;
};

SceneResources init_scene_resources(std::size_t monomer_count) {
  SceneResources res;
  const int rings = (monomer_count > 1500) ? 12 : 20;
  const int slices = (monomer_count > 1500) ? 16 : 24;
  res.sphere_mesh = GenMeshSphere(1.0f, rings, slices);
  res.shader = LoadShaderFromMemory(kSphereVertexShader, kSphereFragmentShader);
  res.view_pos_loc = GetShaderLocation(res.shader, "viewPos");
  res.material = LoadMaterialDefault();
  res.material.shader = res.shader;
  return res;
}

void unload_scene_resources(SceneResources& res) {
  res.material.shader = Shader{};
  UnloadMaterial(res.material);
  UnloadShader(res.shader);
  UnloadMesh(res.sphere_mesh);
}

void render_frame(const Aggregate& agg, const std::vector<Color>& colors, const OrbitCamera& orbit,
                  SceneResources& res, int width, int height, const std::string& source_label,
                  ColorMode color_mode, bool show_rg, bool show_grid, bool auto_rotate,
                  bool show_hud, const std::string& toast_msg) {
  ClearBackground(Color{16, 20, 29, 255});

  const Camera3D cam = orbit.to_raylib_camera();
  if (res.view_pos_loc >= 0) {
    float view_pos[3] = {cam.position.x, cam.position.y, cam.position.z};
    SetShaderValue(res.shader, res.view_pos_loc, view_pos, SHADER_UNIFORM_VEC3);
  }

  BeginMode3D(cam);
  if (show_grid) {
    draw_reference_grid_and_axes(agg.stats);
  }

  for (std::size_t i = 0; i < agg.monomers.size(); ++i) {
    const Monomer& m = agg.monomers[i];
    const float r = static_cast<float>(m.radius);
    const Matrix transform = MatrixMultiply(
        MatrixScale(r, r, r),
        MatrixTranslate(static_cast<float>(m.x), static_cast<float>(m.y), static_cast<float>(m.z)));
    res.material.maps[MATERIAL_MAP_DIFFUSE].color = colors[i];
    DrawMesh(res.sphere_mesh, res.material, transform);
  }

  if (show_rg) {
    draw_rg_overlay(agg.stats);
  }
  EndMode3D();

  if (show_hud) {
    draw_hud(width, height, source_label, agg, color_mode, show_rg, show_grid, auto_rotate, toast_msg);
  }
}

void rebuild_colors(const Aggregate& agg, ColorMode mode, std::vector<Color>& out_colors) {
  out_colors.resize(agg.monomers.size());
  for (std::size_t i = 0; i < agg.monomers.size(); ++i) {
    out_colors[i] = monomer_color(i, agg.monomers.size(), agg.monomers[i], agg.stats, mode);
  }
}

}  // namespace

int main(int argc, char** argv) {
  CliOptions opts;
  std::string cli_error;
  if (!parse_cli(argc, argv, opts, cli_error)) {
    std::cerr << "Error: " << cli_error << "\n\n";
    print_usage(argv[0]);
    return 1;
  }
  if (opts.show_help) {
    print_usage(argv[0]);
    return 0;
  }

  const std::string resolved_screenshot = resolve_user_path(opts.screenshot_path, false);

  LoadResult load_res;
  std::string source_label;
  if (opts.generate) {
    const std::string bin_path = resolve_fractal_binary(opts.fractal_bin, argv[0]);
    std::string generated_text;
    std::string gen_error;
    if (!run_fractal_generator(bin_path, opts.df_arg, opts.kf_arg, opts.n_arg, generated_text, gen_error)) {
      std::cerr << "Error: " << gen_error << "\n";
      return 1;
    }
    load_res = parse_aggregate_string(generated_text, "generated");
    source_label = "Generated (Df=" + opts.df_arg + ", kf=" + opts.kf_arg + ")";
  } else {
    const std::string input_path = resolve_user_path(opts.input_file, true);
    load_res = load_aggregate_file(input_path);
    source_label = std::filesystem::path(input_path).filename().string();
    if (source_label.empty()) {
      source_label = input_path;
    }
  }

  if (!load_res.ok) {
    std::cerr << "Error loading aggregate: " << load_res.error << "\n";
    return 1;
  }

  const Aggregate& agg = load_res.aggregate;
  SetTraceLogLevel(LOG_WARNING);

  const bool headless_shot = !resolved_screenshot.empty();
  unsigned int flags = FLAG_MSAA_4X_HINT;
  if (headless_shot) {
    flags |= FLAG_WINDOW_HIDDEN;
  } else {
    flags |= FLAG_WINDOW_RESIZABLE;
  }
  SetConfigFlags(flags);

  InitWindow(kDefaultWidth, kDefaultHeight, "3D Fractal Aggregate Viewer");
  if (!IsWindowReady()) {
    std::cerr << "Error: failed to initialize OpenGL/window context (check DISPLAY or run under xvfb-run).\n";
    return 1;
  }

  SceneResources res = init_scene_resources(agg.monomers.size());
  OrbitCamera orbit;
  orbit.reset_to(agg.stats);
  orbit.snap_to_desired();

  ColorMode color_mode = ColorMode::Radial;
  bool show_rg = true;
  bool show_grid = true;
  bool auto_rotate = false;
  bool show_hud = true;

  std::vector<Color> colors;
  rebuild_colors(agg, color_mode, colors);

  if (headless_shot) {
    RenderTexture2D target = LoadRenderTexture(kDefaultWidth, kDefaultHeight);
    if (target.id == 0) {
      std::cerr << "Error: failed to allocate offscreen RenderTexture2D.\n";
      unload_scene_resources(res);
      CloseWindow();
      return 1;
    }

    BeginTextureMode(target);
    render_frame(agg, colors, orbit, res, kDefaultWidth, kDefaultHeight, source_label, color_mode,
                 show_rg, show_grid, auto_rotate, show_hud, "");
    EndTextureMode();

    Image img = LoadImageFromTexture(target.texture);
    ImageFlipVertical(&img);
    const std::filesystem::path out_path(resolved_screenshot);
    if (out_path.has_parent_path()) {
      std::error_code ec;
      std::filesystem::create_directories(out_path.parent_path(), ec);
    }
    const bool exported = ExportImage(img, resolved_screenshot.c_str());
    UnloadImage(img);
    UnloadRenderTexture(target);
    unload_scene_resources(res);
    CloseWindow();

    if (!exported) {
      std::cerr << "Error: failed to write screenshot to '" << resolved_screenshot << "'.\n";
      return 1;
    }
    return 0;
  }

  SetTargetFPS(60);
  std::string toast_msg;
  float toast_timer = 0.0f;
  int screenshot_counter = 1;

  while (!WindowShouldClose()) {
    const float dt = std::min(GetFrameTime(), 0.05f);

    if (IsKeyPressed(KEY_R)) {
      orbit.reset_to(agg.stats);
    }
    if (IsKeyPressed(KEY_SPACE)) {
      auto_rotate = !auto_rotate;
    }
    if (IsKeyPressed(KEY_G)) {
      show_grid = !show_grid;
    }
    if (IsKeyPressed(KEY_B)) {
      show_rg = !show_rg;
    }
    if (IsKeyPressed(KEY_H)) {
      show_hud = !show_hud;
    }
    if (IsKeyPressed(KEY_C)) {
      color_mode = static_cast<ColorMode>((static_cast<int>(color_mode) + 1) %
                                          static_cast<int>(ColorMode::Count));
      rebuild_colors(agg, color_mode, colors);
    }

    bool take_shot = IsKeyPressed(KEY_S);
    orbit.update(dt, auto_rotate);

    if (toast_timer > 0.0f) {
      toast_timer -= dt;
      if (toast_timer <= 0.0f) {
        toast_msg.clear();
      }
    }

    const int width = GetScreenWidth();
    const int height = GetScreenHeight();

    BeginDrawing();
    render_frame(agg, colors, orbit, res, width, height, source_label, color_mode, show_rg,
                 show_grid, auto_rotate, show_hud, toast_msg);
    EndDrawing();

    if (take_shot) {
      const std::string out_name =
          "fractal_screenshot_" + std::to_string(screenshot_counter++) + ".png";
      TakeScreenshot(out_name.c_str());
      toast_msg = "Saved " + out_name;
      toast_timer = 2.5f;
    }
  }

  unload_scene_resources(res);
  CloseWindow();
  return 0;
}

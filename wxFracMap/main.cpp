/*
 * main.cpp
 * --------
 * By Mark Garro
 * Date: September 06, 2007
 *
 * The main function can be run cross-platform and provides access to
 * written utilities for fractal generation and analysis.
 */

/*
 * Edited by: Feras Aldahlawi
 * Date: July, 2011
 *
 */

#include <cerrno>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <ctime>
#include <fstream>
#include <iostream>
#include <limits>
#include <sstream>
#include <string>
#include <vector>

#include <sys/wait.h>
#include <unistd.h>

#include "fractal.h"
#include "micrograph.h"
#include "settings.h"

using namespace std;

namespace {

enum MenuOption {
  ESCAPE = 0,
  KEY_NEW_FRACTAL = 1,
  KEY_STRUCTURE_FACTOR = 2,
  KEY_MICROGRAPH = 3,
  KEY_HELP = 4
};

enum OutputFormat {
  FORMAT_POS = 0,
  FORMAT_CSV = 1
};

struct CliOptions {
  bool show_help = false;
  bool interactive_menu = false;
  bool has_seed = false;
  unsigned int seed = 0;
  OutputFormat format = FORMAT_POS;
  string structure_factor_file;
  string micrograph_file;
  unsigned int trials = 25;
  bool unstable = false;
  vector<string> positional;
};

bool parse_double_strict(const char *str, double &out)
{
  if (str == NULL || *str == '\0') return false;
  errno = 0;
  char *endptr = NULL;
  double val = std::strtod(str, &endptr);
  if (errno == ERANGE || endptr == str || *endptr != '\0' || !std::isfinite(val)) {
    return false;
  }
  out = val;
  return true;
}

bool parse_uint_strict(const char *str, unsigned int &out)
{
  if (str == NULL || *str == '\0' || *str == '-') return false;
  errno = 0;
  char *endptr = NULL;
  unsigned long val = std::strtoul(str, &endptr, 10);
  if (errno == ERANGE || endptr == str || *endptr != '\0' ||
      val > std::numeric_limits<unsigned int>::max()) {
    return false;
  }
  out = static_cast<unsigned int>(val);
  return true;
}

void print_usage(ostream &os, const char *program_name)
{
  os << "Usage:\n"
     << "  " << program_name << " <Df> <kf> <N> [options]\n"
     << "  " << program_name << " <N> [options]          (uses default Df=" << FRACTAL_DIMENSION
     << ", kf=" << PREFACTOR << ")\n"
     << "  " << program_name << " --menu [options]\n"
     << "  " << program_name << " --help\n\n"
     << "Positional arguments:\n"
     << "  Df                        Fractal dimension in [1.0, 3.0]\n"
     << "  kf                        Fractal prefactor (> 0)\n"
     << "  N                         Number of monomers (integer > 0)\n\n"
     << "Options:\n"
     << "  --seed <uint>             Deterministic PRNG seed\n"
     << "  --format <pos|csv>        Coordinate output format on stdout (default: pos)\n"
     << "                              pos: '1.   x   y   z   1.   1.' (MSTM format)\n"
     << "                              csv: 'x,y,z'\n"
     << "  --structure-factor <file> Compute 3D structure factor S(q) and write to <file>\n"
     << "  --micrograph <file>       Run 2D micrograph projection analysis and write to <file>\n"
     << "  --trials <N>              Number of micrograph orientation trials (default: 25)\n"
     << "  --unstable                Use random (unsettled) orientations instead of stable facets\n"
     << "  --menu                    Launch interactive menu\n"
     << "  -h, --help                Show this help message and exit\n";
}

void print_input_error(const char *program_name, const string &error_msg)
{
  cerr << "Error: " << error_msg << "\n\n";
  print_usage(cerr, program_name);
}

bool parse_cli_args(int argc, const char **argv, CliOptions &opts)
{
  for (int i = 1; i < argc; i++) {
    string arg = argv[i];
    if (arg == "-h" || arg == "--help") {
      opts.show_help = true;
      return true;
    } else if (arg == "--menu") {
      opts.interactive_menu = true;
    } else if (arg == "--unstable") {
      opts.unstable = true;
    } else if (arg == "--seed") {
      if (i + 1 >= argc) {
        print_input_error(argv[0], "Missing value for --seed");
        return false;
      }
      if (!parse_uint_strict(argv[++i], opts.seed)) {
        print_input_error(argv[0], "Invalid --seed value (expected unsigned integer)");
        return false;
      }
      opts.has_seed = true;
    } else if (arg == "--format") {
      if (i + 1 >= argc) {
        print_input_error(argv[0], "Missing value for --format");
        return false;
      }
      string fmt = argv[++i];
      if (fmt == "pos") {
        opts.format = FORMAT_POS;
      } else if (fmt == "csv") {
        opts.format = FORMAT_CSV;
      } else {
        print_input_error(argv[0], "Invalid --format value (expected 'pos' or 'csv')");
        return false;
      }
    } else if (arg == "--structure-factor") {
      if (i + 1 >= argc) {
        print_input_error(argv[0], "Missing filename for --structure-factor");
        return false;
      }
      opts.structure_factor_file = argv[++i];
    } else if (arg == "--micrograph") {
      if (i + 1 >= argc) {
        print_input_error(argv[0], "Missing filename for --micrograph");
        return false;
      }
      opts.micrograph_file = argv[++i];
    } else if (arg == "--trials") {
      if (i + 1 >= argc) {
        print_input_error(argv[0], "Missing value for --trials");
        return false;
      }
      if (!parse_uint_strict(argv[++i], opts.trials) || opts.trials == 0) {
        print_input_error(argv[0], "Invalid --trials value (expected integer > 0)");
        return false;
      }
    } else if (!arg.empty() && arg[0] == '-') {
      print_input_error(argv[0], "Unknown option: " + arg);
      return false;
    } else {
      opts.positional.push_back(arg);
    }
  }
  return true;
}

bool validate_and_apply_params(const char *program_name, const vector<string> &pos, Fractal &f, unsigned int &out_size)
{
  double Df = FRACTAL_DIMENSION;
  double kf = PREFACTOR;
  unsigned int size = 0;

  if (pos.size() == 1) {
    if (!parse_uint_strict(pos[0].c_str(), size) || size == 0) {
      print_input_error(program_name, "Invalid Size. Range: Integer > 0");
      return false;
    }
  } else if (pos.size() == 3) {
    if (!parse_double_strict(pos[0].c_str(), Df) || Df < 1.0 || Df > 3.0) {
      print_input_error(program_name, "Invalid Fractal Dimension. Range: [1.0, 3.0]");
      return false;
    }
    if (!parse_double_strict(pos[1].c_str(), kf) || kf <= 0.0) {
      print_input_error(program_name, "Invalid Prefactor. Range: (0.0, inf)");
      return false;
    }
    if (!parse_uint_strict(pos[2].c_str(), size) || size == 0) {
      print_input_error(program_name, "Invalid Size. Range: Integer > 0");
      return false;
    }
  } else {
    print_input_error(program_name, "Expected either <N> or <Df> <kf> <N> positional arguments");
    return false;
  }

  f.set_Df(Df);
  f.set_kf(kf);
  out_size = size;
  return true;
}

bool generate_fractal(Fractal *base, unsigned int fractal_size, bool verbose)
{
  unsigned int removals = 0;

  while (base->size() < fractal_size) {
    try {
      if (removals > fractal_size) {
        if (verbose) cerr << "Too many failures -- Ending execution!" << endl;
        return false;
      }
      if (!base->create_monomer()) {
        if (base->size() > 0) {
          base->remove_last();
        }
        removals++;
        continue;
      }
    } catch (...) {
      if (verbose) cerr << "Unknown Error in Fractal Creation." << endl;
      return false;
    }
  }

  return true;
}

void pre_programmed_thread(int cpuNum, int cpus, unsigned int base_seed)
{
  const int Min_Size = 10, Max_Size = 500;
  const double minD = 1.0, maxD = 3.0, Dstep = 0.01;
  const unsigned int Num_Trials = 100;

  std::srand(base_seed + static_cast<unsigned int>(cpuNum));

  double k = 1.19;
  for (double D = minD; D < maxD; D += Dstep) {
    for (unsigned int i = static_cast<unsigned int>(cpuNum); i < Num_Trials; i += static_cast<unsigned int>(cpus)) {
      unsigned int N = static_cast<unsigned int>(
          (static_cast<double>(std::rand()) / RAND_MAX) * (Max_Size - Min_Size) + Min_Size);

      Fractal base;
      base.set_Df(D);
      base.set_kf(k);

      if (generate_fractal(&base, N, false)) {
        char fileStable[255];
        char fileUnstable[255];

        std::snprintf(fileStable, sizeof(fileStable), "stable_%g_%g_%03u_%03u.txt", k, D, N, i);
        ofstream outputStable(fileStable, ios::trunc);

        std::snprintf(fileUnstable, sizeof(fileUnstable), "unstable_%g_%g_%03u_%03u.txt", k, D, N, i);
        ofstream outputUnstable(fileUnstable, ios::trunc);

        if (outputStable.is_open()) {
          base.orient_random(outputStable, 25, true);
        }
        if (outputUnstable.is_open()) {
          base.orient_random(outputUnstable, 25, false);
        }
      }
    }
  }
}

void pre_programmed()
{
  const int cpus = 4;
  vector<pid_t> pids(static_cast<std::size_t>(cpus), -1);
  unsigned int base_seed = static_cast<unsigned int>(std::time(NULL));

  for (int i = 0; i < cpus; i++) {
    pids[static_cast<std::size_t>(i)] = fork();
    if (pids[static_cast<std::size_t>(i)] == 0) {
      pre_programmed_thread(i, cpus, base_seed);
      std::_Exit(0);
    }
  }

  for (int i = 0; i < cpus; i++) {
    int status = 0;
    if (pids[static_cast<std::size_t>(i)] > 0) {
      do {
        waitpid(pids[static_cast<std::size_t>(i)], &status, 0);
      } while (!WIFEXITED(status) && !WIFSIGNALED(status));
    }
  }
}

void print_menu(const Fractal & base)
{
  cout << "Fractal Parameters: N = " << base.size()
       << ", Df = " << base.get_Df()
       << ", kf = " << base.get_kf()
       << ", Rg = " << base.Rg() << endl;
  cout << "Choose an option to continue." << endl;
  cout << "Fractal menu:" << endl;
  cout << "\t" << ESCAPE << ": Exit" << endl;
  cout << "\t" << KEY_NEW_FRACTAL << ": Clear current fractal and create a new fractal" << endl;
  cout << "\t" << KEY_STRUCTURE_FACTOR << ": Calculate Structure Factor of Current Fractal" << endl;
  cout << "\t" << KEY_MICROGRAPH << ": 2D Micrograph Analysis" << endl;
  cout << "\t" << KEY_HELP << ": Help" << endl;
}

bool prompt_and_generate(Fractal & base)
{
  double Df = FRACTAL_DIMENSION;
  double kf = PREFACTOR;
  unsigned int N = 0;

  cout << "Fractal Dimension [1.0 - 3.0]? ";
  if (!(cin >> Df) || Df < 1.0 || Df > 3.0) {
    cerr << "Invalid Fractal Dimension." << endl;
    return false;
  }
  cout << "Prefactor (> 0)? ";
  if (!(cin >> kf) || kf <= 0.0) {
    cerr << "Invalid Prefactor." << endl;
    return false;
  }
  cout << "Fractal Size (> 0)? ";
  if (!(cin >> N) || N == 0) {
    cerr << "Invalid Size." << endl;
    return false;
  }

  base.clear();
  base.set_Df(Df);
  base.set_kf(kf);
  return generate_fractal(&base, N, true);
}

int run_interactive_menu(Fractal & base, const char *program_name)
{
  if (base.size() == 0) {
    cout << "Proceed with prearranged program? (yes/no): ";
    string answer;
    if (!(cin >> answer)) {
      return 0;
    }
    if (answer == "yes") {
      pre_programmed();
      return 0;
    }
    if (!prompt_and_generate(base)) {
      return 1;
    }
  }

  while (true) {
    print_menu(base);
    int key = 0;
    if (!(cin >> key)) {
      break;
    }
    if (key == ESCAPE) {
      break;
    } else if (key == KEY_NEW_FRACTAL) {
      prompt_and_generate(base);
    } else if (key == KEY_STRUCTURE_FACTOR) {
      cout << "Output filename for structure factor: ";
      string filename;
      if (cin >> filename) {
        ofstream out(filename.c_str(), ios::trunc);
        if (!out.is_open()) {
          cerr << "Error: Could not open output file: " << filename << endl;
        } else {
          base.structurec(out);
          cout << "Structure factor written to " << filename << endl;
        }
      }
    } else if (key == KEY_MICROGRAPH) {
      cout << "Output filename for micrograph analysis: ";
      string filename;
      if (cin >> filename) {
        ofstream out(filename.c_str(), ios::trunc);
        if (!out.is_open()) {
          cerr << "Error: Could not open output file: " << filename << endl;
        } else {
          base.orient_random(out, 25, true);
          cout << "Micrograph analysis written to " << filename << endl;
        }
      }
    } else if (key == KEY_HELP) {
      print_usage(cout, program_name);
    } else {
      cout << "Unknown option: " << key << endl;
    }
  }
  return 0;
}

void write_coordinates(ostream &os, const Fractal &base, OutputFormat fmt)
{
  for (unsigned int i = 0; i < base.size(); i++) {
    if (fmt == FORMAT_CSV) {
      os << base[i].x << ',' << base[i].y << ',' << base[i].z << '\n';
    } else {
      os << "1.   " << base[i].x << "   " << base[i].y << "   " << base[i].z << "   1.   1.\n";
    }
  }
}

} // namespace

int main(int argc, const char **argv)
{
  CliOptions opts;
  if (!parse_cli_args(argc, argv, opts)) {
    return 1;
  }

  if (opts.show_help) {
    print_usage(cout, argv[0]);
    return 0;
  }

  unsigned int seed = opts.has_seed ? opts.seed : static_cast<unsigned int>(std::time(NULL));
  std::srand(seed);

  Fractal base;

  if (opts.interactive_menu) {
    if (!opts.positional.empty()) {
      unsigned int fractal_size = 0;
      if (!validate_and_apply_params(argv[0], opts.positional, base, fractal_size)) {
        return 1;
      }
      if (!generate_fractal(&base, fractal_size, true)) {
        return 1;
      }
    }
    return run_interactive_menu(base, argv[0]);
  }

  if (opts.positional.empty()) {
    print_usage(cerr, argv[0]);
    return 1;
  }

  unsigned int fractal_size = 0;
  if (!validate_and_apply_params(argv[0], opts.positional, base, fractal_size)) {
    return 1;
  }

  if (!generate_fractal(&base, fractal_size, true)) {
    return 1;
  }

  write_coordinates(cout, base, opts.format);

  if (!opts.structure_factor_file.empty()) {
    ofstream sf_out(opts.structure_factor_file.c_str(), ios::trunc);
    if (!sf_out.is_open()) {
      cerr << "Error: Could not open structure factor output file: " << opts.structure_factor_file << endl;
      return 1;
    }
    base.structurec(sf_out);
  }

  if (!opts.micrograph_file.empty()) {
    ofstream mg_out(opts.micrograph_file.c_str(), ios::trunc);
    if (!mg_out.is_open()) {
      cerr << "Error: Could not open micrograph output file: " << opts.micrograph_file << endl;
      return 1;
    }
    base.orient_random(mg_out, opts.trials, !opts.unstable);
  }

  return 0;
}

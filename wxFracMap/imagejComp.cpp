#include <cmath>
#include <cstdlib>
#include <fstream>
#include <iostream>
#include <sstream>
#include <string>
#include <vector>

#include "micrograph.h"

using namespace std;

bool parseFile(const char* filename, vector<vector<bool> > & img)
{
  ifstream imageJfile(filename);
  if (!imageJfile.is_open()) {
    cerr << "Error: Could not open file: " << filename << endl;
    return false;
  }

  string s;
  vector<bool> row;

  while (getline(imageJfile, s)) {
    istringstream ss(s);
    double d;

    row.clear();
    while (ss >> d) {
      row.push_back(d == 0.0);
    }
    if (!row.empty()) {
      img.push_back(row);
    }
  }

  if (img.empty()) {
    cerr << "Error: Image file is empty or contains no valid pixel rows: " << filename << endl;
    return false;
  }

  return true;
}

void printAnalysis(Micrograph & micro)
{
  cout << "Area, Perimeter, Lmax, width, 2d D (Mass Ball), R^2, 2d D (Mass Grid), R^2, 2d D (Perim Grid), R^2, 2d D (Sorensen), R^2, 2d Rg" << endl;

  pair<double, double> dim = micro.Df();
  pair<double, double> perDf = micro.perdf(); // Sorensen
  pair<double, double> dim_grid = micro.Df_grid();
  pair<double, double> perimDf_grid = micro.perimeterDf_grid();

  double length = 0.0, width = 0.0;
  micro.dimensions(length, width);

  cout << micro.Area() << ", ";
  cout << micro.Perimeter() << ", ";
  cout << length << ", ";
  cout << width << ", ";
  cout << dim.first << ", ";
  cout << dim.second << ", ";
  cout << dim_grid.first << ", ";
  cout << dim_grid.second << ", ";
  cout << perimDf_grid.first << ", ";
  cout << perimDf_grid.second << ", ";
  cout << perDf.first << ", ";
  cout << perDf.second << ", ";
  cout << micro.Rg() << endl;
}

int main(int argc, char** argv)
{
  if (argc != 2) {
    cerr << "Usage: " << argv[0] << " <image_matrix_file>" << endl;
    return 1;
  }

  vector<vector<bool> > img;
  if (!parseFile(argv[1], img)) {
    return 1;
  }

  Micrograph m(img);
  printAnalysis(m);

  return 0;
}

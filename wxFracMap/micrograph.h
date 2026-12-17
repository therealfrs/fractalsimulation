/*
 * micrograph.h
 * --------
 * By Mark Garro
 * Date: September 06, 2007
 */

#ifndef WXFRACMAP_MICROGRAPH_H
#define WXFRACMAP_MICROGRAPH_H

#include <algorithm>
#include <cstdlib>
#include <ctime>
#include <iostream>
#include <vector>

#include "fractal.h"
#include "settings.h"
#include "Vector_2.h"

using namespace std;

class Micrograph {
public:
	Micrograph(Fractal & fractal) : cols(0), rows(0), _Rg(0.0)
	{
		make_pixels(fractal); // This needs to be done first
		make_points();        // This next
		make_boundary();

		calc_info();          // Alright we can calc now.
	}

	//This code will be needed to open threshed micrographs
	Micrograph(const vector<vector<bool> > & img) : cols(0), rows(0), _Rg(0.0)
	{
		if (img.empty()) {
			return;
		}
		std::size_t max_cols = 0;
		for (std::size_t r = 0; r < img.size(); ++r) {
			max_cols = std::max(max_cols, img[r].size());
		}
		if (max_cols == 0) {
			return;
		}

		rows = static_cast<long>(img.size());
		cols = static_cast<long>(max_cols);
		pixels = img;
		for (std::size_t r = 0; r < pixels.size(); ++r) {
			if (pixels[r].size() < max_cols) {
				pixels[r].resize(max_cols, false);
			}
		}

		make_points();
		make_boundary();
		calc_info();
	}

	~Micrograph() = default;

	double Rg() const;
	Vector_2 cm() const;
	double Nproj() const;
	double Area() const;
	double Perimeter() const;

	pair<double, double> Df();
	pair<double, double> Df_grid();
	pair<double, double> perimeterDf_grid();
	pair<double, double> perdf();

	void dimensions(double &length, double &width) const;

	char* getBitArray(unsigned int &width);
	char* getBoundaryBitArray(unsigned int &width);

private:
	//Setup the basic data for running the algorithms
	void make_pixels(Fractal & _fractal);
	void make_points();
	void make_boundary();
	void make_boundary_pixels(vector<vector<bool> > & boundaryPixels);
	char* makeBitarray(vector<vector<bool> > & pixelArr, unsigned int & sideSize);

	void calc_info();

	pair<double, double> boxcount_ball( const vector<Vector_2>& space ) const;
	pair<double, double> boxcount_grid( const vector<Vector_2>& space ) const;

	long cols, rows;
	vector<vector<bool> > pixels;
	vector<Vector_2> points;
	vector<Vector_2> boundary;

	Vector_2 _cm;
	double _Rg;
	static const int _monomer_radius = 10; // This is only for make_pixels to construct a fake micrograph from a Fractal class
};
#endif

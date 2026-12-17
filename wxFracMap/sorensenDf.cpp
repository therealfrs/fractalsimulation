/*
 * sorensenDf.cpp
 * --------
 * By Mark Garro
 * Date: September 06, 2007
 */

#include <algorithm>
#include <cassert>
#include <cmath>
#include <fstream>
#include <iostream>
#include <utility>
#include <vector>

#include "settings.h"
#include "fractal.h"
#include "micrograph.h"

const unsigned int GRID_STEPS = 25;
const double GRID_MIN_SIZE = 1.0;
const double GRID_MAX_SIZE = 40.0;

/* Sorensen Fractal Df */
pair<double,double>
Micrograph::perdf()
{
	if(points.empty() || rows <= 0 || cols <= 0)
	{
		return pair<double, double>(0.0, 0.0);
	}

	try
	{
		LinRegression<double, double> plot;
		vector<vector<bool> > grid;
		vector<double> perimeterval, gridval;
		vector<bool> colResizer;

		double gratio = GRID_MAX_SIZE / GRID_MIN_SIZE;

		for(unsigned int grids = 0; grids < GRID_STEPS; grids++)
		{
			double gpower = static_cast<double>(grids) / static_cast<double>(GRID_STEPS - 1);
			double grid_size = GRID_MIN_SIZE * std::pow(gratio, gpower);
			int grids_on_side = static_cast<int>(std::max(rows, cols) / grid_size);

			colResizer.assign(static_cast<std::size_t>(grids_on_side) + 1, false);
			grid.assign(static_cast<std::size_t>(grids_on_side) + 1, colResizer);

			assert(grid.size() == grid[0].size());

			for(vector<Vector_2>::const_iterator i = points.begin(); i != points.end(); ++i)
			{
				int gx = static_cast<int>(std::floor(i->x / grid_size));
				int gy = static_cast<int>(std::floor(i->y / grid_size));
				gx = std::max(0, std::min(grids_on_side, gx));
				gy = std::max(0, std::min(grids_on_side, gy));
				grid[gx][gy] = true;
			}

			int perimeter_pts = 0;

			for(std::size_t i = 0; i < grid.size(); i++)
			{
				for(std::size_t j = 0; j < grid.size(); j++)
				{
					if(i > 0 && i < (grid.size() - 1) &&
						j > 0 && j < (grid.size() - 1))
					{
						if(grid[i - 1][j] &&
							grid[i][j - 1] &&
							grid[i][j + 1] &&
							grid[i + 1][j]) continue;
					}

					if(grid[i][j])
					{
						perimeter_pts++;
					}
				}
			}

			perimeterval.push_back(static_cast<double>(perimeter_pts));
			gridval.push_back(grid_size);
		}

		for(unsigned int i = 0; i < GRID_STEPS; i++)
		{
			if(perimeterval[i] > 0.0 && std::log(gridval[i]) > 1.0)
			{
				plot.add_x(std::log(gridval[i]));
				plot.add_y(std::log(perimeterval[i]));
			}
		}

		return pair<double, double>(-1.0 * plot.slope(), plot.Rsquared());
	}
	catch(...)
	{
		throw 2;
	}
}

/*
 * boxcountDf.cpp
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

//Mass ball counting.
pair<double, double> Micrograph::Df()
{
	return boxcount_ball(points);
}

//Mass box counting.
pair<double, double> Micrograph::Df_grid()
{
  return boxcount_grid(points);
}

//Boundary Box Counting.
// Take Boundary of original image; Do box counting on this same boundary resized
pair<double,double> Micrograph::perimeterDf_grid()
{
  return boxcount_grid(boundary);
}

/* Open Ball Box Counting */
pair<double, double> Micrograph::boxcount_ball( const vector<Vector_2>& space ) const
{
  if(space.empty() || Rg() <= 0.0)
  {
    return pair<double, double>(0.0, 0.0);
  }

  Vector_2 center = cm();
	std::size_t num_slots = static_cast<std::size_t>(std::ceil(Rg()));
	if(num_slots == 0)
	{
	  return pair<double, double>(0.0, 0.0);
	}

	vector<vector<Vector_2> > freqArr(num_slots);
	LinRegression<double,double> plot;

	//Sort them by radius
	for(vector<Vector_2>::const_iterator iter = space.begin(); iter != space.end(); ++iter)
	{
	  double dist = center.distance(*iter);
	  std::size_t i = static_cast<std::size_t>(std::floor(dist));

		if(i >= freqArr.size()) continue; //Cutoff at the Radius of Gyration

		//Put them in the R boxes
		freqArr[i].push_back(*iter);
	}

	//We're now doing the log-log data plot.
	std::size_t count = 0;
	double Rg_i_sum = 0.0;

	for(std::size_t i = 0; i < freqArr.size(); i++)
	{
		count += freqArr[i].size();
		if(count == 0) continue;

		for(vector<Vector_2>::const_iterator iter = freqArr[i].begin(); iter != freqArr[i].end(); ++iter)
		{
			Rg_i_sum += center.square_difference(*iter);
		}

		double Rg_i = std::sqrt(Rg_i_sum / static_cast<double>(count));
		double Nproj_i = static_cast<double>(count);

		if(Rg_i > 0.0 && Nproj_i > 0.0 && std::log(Rg_i) > 1.0 && std::log(Nproj_i) > 1.0)
		{
		  plot.add_x(std::log(Rg_i)); // Log - Log Scale
		  plot.add_y(std::log(Nproj_i));
		}
	}

	return pair<double, double>(plot.slope(), plot.Rsquared());
}

/* Box Counting */
pair<double, double> Micrograph::boxcount_grid( const vector<Vector_2>& space ) const
{
  if(space.empty() || rows <= 0 || cols <= 0)
  {
    return pair<double, double>(0.0, 0.0);
  }

  const unsigned int GRID_STEPS = 25;
  const double GRID_MIN_SIZE = 1.0;
  const double GRID_MAX_SIZE = 40.0;

  LinRegression<double, double> plot;
  vector<vector<bool> > grid;
  vector<double> volval, gridval;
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

	for(vector<Vector_2>::const_iterator i = space.begin(); i != space.end(); ++i)
	{
	  int gx = static_cast<int>(std::floor(i->x / grid_size));
	  int gy = static_cast<int>(std::floor(i->y / grid_size));
	  gx = std::max(0, std::min(grids_on_side, gx));
	  gy = std::max(0, std::min(grids_on_side, gy));
	  grid[gx][gy] = true;
	}

	int volume = 0;

	for(std::size_t i = 0; i < grid.size(); i++)
	{
	  for(std::size_t j = 0; j < grid.size(); j++)
	  {
		if(grid[i][j])
		{
		  volume++;
		}
	  }
	}

	volval.push_back(static_cast<double>(volume));
	gridval.push_back(grid_size);
  }

  for(unsigned int i = 0; i < GRID_STEPS; i++)
  {
	if(volval[i] > 0.0 && std::log(gridval[i]) > 1.0)
	{
	  plot.add_x(std::log(gridval[i]));
	  plot.add_y(std::log(volval[i]));
	}
  }

  return pair<double, double>(-1.0 * plot.slope(), plot.Rsquared());
}

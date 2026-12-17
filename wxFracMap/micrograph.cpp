/*
 * micrograph.cpp
 * --------
 * By Mark Garro
 * Date: September 06, 2007
 */

#include <algorithm>
#include <cmath>
#include <fstream>
#include <iostream>
#include <vector>

#include "settings.h"
#include "fractal.h"
#include "micrograph.h"
using namespace std;

Vector_2 Micrograph::cm() const
{
	return _cm;
}

double Micrograph::Rg() const
{
  return _Rg;
}

double Micrograph::Area() const
{
  return static_cast<double>(points.size());
}

double Micrograph::Perimeter() const
{
  return static_cast<double>(boundary.size());
}

double Micrograph::Nproj() const
{
  return static_cast<double>(points.size()) / (PI * (_monomer_radius * _monomer_radius));
}

void Micrograph::dimensions(double &length, double &width) const
{
  if(boundary.size() < 2)
  {
    length = 0.0;
    width = 0.0;
    return;
  }

  double maxDist = 0.0;
  Vector_2 ref1(0, 0), ref2(0, 0);

  for(std::size_t i = 0; i < boundary.size(); i++)
  {
    for(std::size_t j = i + 1; j < boundary.size(); j++)
    {
      double dist = boundary[i].distance(boundary[j]);

      if(dist > maxDist || (i == 0 && j == 1))
      {
        maxDist = dist;
        ref1 = boundary[i];
        ref2 = boundary[j];
      }
    }
  }

  if(maxDist == 0.0)
  {
    length = 0.0;
    width = 0.0;
    return;
  }

  Vector_2 maxLengthVec = (ref1 - ref2).normalize();
  double maxw_max = 0.0, maxw_min = 0.0;

  for(std::size_t i = 0; i < boundary.size(); i++)
  {
    double projection = boundary[i].X(maxLengthVec);

    if(projection < maxw_min || i == 0) maxw_min = projection;
    if(projection > maxw_max || i == 0) maxw_max = projection;
  }

  length = maxDist;
  width = maxw_max - maxw_min;
}

void Micrograph::calc_info()
{
	_cm = Vector_2(0.0, 0.0);
	if(points.empty())
	{
		_Rg = 0.0;
		return;
	}

	for(vector<Vector_2>::const_iterator iter = points.begin(); iter != points.end(); ++iter)
	{
		_cm += *iter;
	}
	_cm = _cm / static_cast<double>(points.size());

	double Rg_sum = 0.0;

	for(vector<Vector_2>::const_iterator iter = points.begin(); iter != points.end(); ++iter)
	{
		Rg_sum += _cm.square_difference(*iter);
	}

	_Rg = std::sqrt(std::max(0.0, Rg_sum / static_cast<double>(points.size())));
}

void Micrograph::make_pixels(Fractal & _fractal)
{
	pixels.clear();
	rows = cols = 0;

	if(_fractal.monomers().empty())
	{
		return;
	}

	double min_x = 1e18, max_x = -1e18;
	double min_y = 1e18, max_y = -1e18;

	double ri = _fractal.radius();

	for(vector<Vector_3>::const_iterator itr = _fractal.monomers().begin(); itr != _fractal.monomers().end(); ++itr)
	{
		//Include the boundary of the monomers in the min and max values
		if(itr->x - ri < min_x) min_x = itr->x - ri;
		if(itr->y - ri < min_y) min_y = itr->y - ri;
		if(itr->x + ri > max_x) max_x = itr->x + ri;
		if(itr->y + ri > max_y) max_y = itr->y + ri;
	}

	double xSize = max_x - min_x, ySize = max_y - min_y;
	unsigned int m_len = static_cast<unsigned int>(std::ceil(std::max(xSize, ySize) + 2.0 * ri)) * PARTS_PER_RADIUS;

	m_len = m_len + 8 - m_len % 8;

	vector<bool> col(m_len, false);
	pixels.resize(m_len, col);

	rows = cols = static_cast<long>(m_len);

	for(vector<Vector_3>::const_iterator itr = _fractal.monomers().begin(); itr != _fractal.monomers().end(); ++itr)
	{
		Vector_3 curr_pt = *itr;

		for(double j = -ri; j < ri; j += 0.05)
		{
			for(double k = -ri; k < ri; k += 0.05)
			{
				if(((j)*(j) + (k)*(k)) < ri * ri)
				{
					int px = static_cast<int>(std::floor((curr_pt.x - min_x + j) * PARTS_PER_RADIUS));
					int py = static_cast<int>(std::floor((curr_pt.y - min_y + k) * PARTS_PER_RADIUS));
					px = std::max(0, std::min(static_cast<int>(m_len) - 1, px));
					py = std::max(0, std::min(static_cast<int>(m_len) - 1, py));
					pixels[px][py] = true;
				}
			}
		}
	}
}

void Micrograph::make_points()
{
	points.clear();

	for(long x = 0; x < rows; x++)
	{
		for(long y = 0; y < cols; y++)
		{
			if(pixels[x][y])
			{
				points.push_back(Vector_2(static_cast<double>(x), static_cast<double>(y)));
			}
		}
	}
}

//Makes a boundary points array
void Micrograph::make_boundary()
{
	boundary.clear();

	for(long x = 0; x < rows; x++)
	{
		for(long y = 0; y < cols; y++)
		{
			if(pixels[x][y])
			{
				bool foundAdj = false;

				if(x == 0 || y == 0 || x == rows - 1 || y == cols - 1)
				{
					foundAdj = true;
				}
				else
				{
					//Loop through all 8 neighbors.
					for(int i = -1; i <= 1; i++)
					{
						for(int j = -1; j <= 1; j++)
						{
							if(!pixels[x + i][y + j])
							{
								foundAdj = true;
							}
						}
					}
				}

				if(foundAdj)
				{
					boundary.push_back(Vector_2(static_cast<double>(x), static_cast<double>(y)));
				}
			}
		}
	}
}

//Returns a square bit array.
//Make sure to deallocate this yourself with free()!
char* Micrograph::makeBitarray(vector<vector<bool> > & pixelArr, unsigned int & sideSize)
{
	if(pixelArr.empty())
	{
		sideSize = 0;
		return NULL;
	}

	unsigned int pixel = 0;
	sideSize = static_cast<unsigned int>(pixelArr.size());

	const unsigned int bitsPerInd = 8;

	unsigned int arrSize = ((sideSize * sideSize) / bitsPerInd) + 1;
	char * bitarray = static_cast<char*>(std::malloc(arrSize));
	if(bitarray == NULL)
	{
		sideSize = 0;
		return NULL;
	}

	for(unsigned int i = 0; i < arrSize; i++)
		bitarray[i] = 0;

	for(vector<vector<bool> >::const_iterator rowItr = pixelArr.begin(); rowItr != pixelArr.end(); ++rowItr)
	{
		for(vector<bool>::const_iterator colItr = rowItr->begin(); colItr != rowItr->end(); ++colItr)
		{
			unsigned int ind = pixel / bitsPerInd;
			unsigned int bit = pixel % bitsPerInd;

			if(*colItr)
			{
				bitarray[ind] = static_cast<char>(static_cast<unsigned char>(bitarray[ind]) | (1U << bit));
			}

			pixel++;
		}
	}

	return bitarray;
}

char* Micrograph::getBitArray(unsigned int & sideSize)
{
  return makeBitarray(pixels, sideSize);
}

char* Micrograph::getBoundaryBitArray(unsigned int & sideSize)
{
  vector<vector<bool> > boundaryPixels;
  make_boundary_pixels(boundaryPixels);
  return makeBitarray(boundaryPixels, sideSize);
}

//This is for debug visualization.
void Micrograph::make_boundary_pixels(vector<vector<bool> > & boundaryPixels)
{
	boundaryPixels.clear();
	if(boundary.empty())
	{
		return;
	}

	double min_x = 1e18, max_x = -1e18;
	double min_y = 1e18, max_y = -1e18;

	double ri = 1.0;

	for(vector<Vector_2>::const_iterator itr = boundary.begin(); itr != boundary.end(); ++itr)
	{
		if(itr->x - ri < min_x) min_x = itr->x - ri;
		if(itr->y - ri < min_y) min_y = itr->y - ri;
		if(itr->x + ri > max_x) max_x = itr->x + ri;
		if(itr->y + ri > max_y) max_y = itr->y + ri;
	}

	double xSize = max_x - min_x, ySize = max_y - min_y;
	unsigned int m_len = static_cast<unsigned int>(std::ceil(std::max(xSize, ySize) + 2.0 * ri));

	m_len = m_len + 8 - m_len % 8;

	vector<bool> col(m_len, false);
	boundaryPixels.resize(m_len, col);

	for(vector<Vector_2>::const_iterator itr = boundary.begin(); itr != boundary.end(); ++itr)
	{
		Vector_2 curr_pt = *itr;

		if(curr_pt.x - min_x < m_len && curr_pt.y - min_y < m_len &&
			curr_pt.x - min_x >= 0 && curr_pt.y - min_y >= 0)
		{
			boundaryPixels[static_cast<std::size_t>(curr_pt.x - min_x)]
			              [static_cast<std::size_t>(curr_pt.y - min_y)] = true;
		}
	}
}

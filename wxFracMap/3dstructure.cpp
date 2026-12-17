/*
 * 3dstructure.cpp
 * --------
 * By Mark Garro
 * Date: September 06, 2007
 */

#include <algorithm>
#include <cmath>
#include <cstdlib>
#include <fstream>
#include <iostream>
#include <vector>
using namespace std;

#include "fractal.h"
#include "settings.h"

const int STRUCTURE_ITER = 500;
const int ANG_ITER = 100; // Was 2000
const int STRUCTURE_PRECISION = 1000;

/* Structure factor of the fractal */
void Fractal::structurec(ofstream & output)
{
  output << "Qcount, Qval, Angsum\n";

  if(_fractal.empty())
  {
    return;
  }

  create_box();
  if(points.empty() || num_parts <= 0)
  {
    return;
  }

  double npts = static_cast<double>(points.size());
  double qmin = 2.0 * PI / num_parts * 0.1;
  double qmax = 2.0 * PI / (2.0 * _a * PARTS_PER_RADIUS) * 2.0;
  double qfactor = std::pow((qmax / qmin), (1.0 / (static_cast<double>(STRUCTURE_ITER) - 1.0)));

  for(int i = 0; i < STRUCTURE_ITER; i++)
  {
    double qval = qmin * std::pow(qfactor, i);
    double Angsum = 0.0;

    for(int j = 0; j < ANG_ITER; ++j)
    {
      Vector_3 qvec = RandomVec();
      qvec *= qval;

      double Resum = 0.0;
      double Imsum = 0.0;

      for(int k = 0; k < STRUCTURE_PRECISION; k++)
      {
        std::size_t rand_pt = static_cast<std::size_t>(std::rand()) % points.size();
        double dotprod = points[rand_pt] * qvec;

        Resum += std::cos(dotprod);
        Imsum += std::sin(dotprod);
      }
      Resum *= npts / STRUCTURE_PRECISION;
      Imsum *= npts / STRUCTURE_PRECISION;

      double Sqtotsum = (Resum * Resum + Imsum * Imsum) / (npts * npts);
      Angsum += Sqtotsum / ANG_ITER;
    }

    double log_s = std::log(std::max(1e-300, Angsum));
    output << i + 1 << ", " << std::log(qval) << ", " << log_s << '\n';
  }
}

void Fractal::create_box()
{
  if(box_created)
    return;

  points.clear();
  if(_fractal.empty())
  {
    box_length = 0.0;
    num_parts = 0;
    box_created = true;
    return;
  }

  Vector_3 temp;
  box_length = 0.0;

  for(vector<Vector_3>::const_iterator iter = _fractal.begin(); iter != _fractal.end(); ++iter)
  {
    double d = _Rmean.distance(*iter);
    if(d > box_length) box_length = d;
  }

  box_length += _a + 1.0;
  box_length *= 2.0;

  num_parts = static_cast<int>(box_length / _a * PARTS_PER_RADIUS);

  for(vector<Vector_3>::const_iterator iter = _fractal.begin(); iter != _fractal.end(); ++iter)
  {
    for(int xcoord = 0; xcoord <= (PARTS_PER_RADIUS * 2 + 1); ++xcoord)
    {
      for(int ycoord = 0; ycoord <= (PARTS_PER_RADIUS * 2 + 1); ++ycoord)
      {
        for(int zcoord = 0; zcoord <= (PARTS_PER_RADIUS * 2 + 1); ++zcoord)
        {
          temp.initialize(static_cast<GLdouble>(xcoord) / PARTS_PER_RADIUS - _a,
                          static_cast<GLdouble>(ycoord) / PARTS_PER_RADIUS - _a,
                          static_cast<GLdouble>(zcoord) / PARTS_PER_RADIUS - _a);
          temp += *iter;
          if(temp.distance(*iter) < _a)
          {
            points.push_back(temp);
          }
        }
      }
    }
  }
  box_created = true;
}

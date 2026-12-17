/*
 * orientation.cpp
 * --------
 * By Mark Garro
 * Date: September 06, 2007
 */

#include <cmath>
#include <fstream>
#include <iostream>
#include <sstream>
#include <vector>

#include "settings.h"
#include "fractal.h"
#include "micrograph.h"

using namespace std;

void Fractal::orient_random(ofstream & output, unsigned int num_trials, bool stablize)
{
  unsigned int success = 0;
  unsigned int attempts = 0;
  unsigned int max_attempts = (num_trials == 0) ? 0 : num_trials * 20;
  Vector_3 seed, newOrientation;

  Vector_3 backupCM = cm();
  vector<Vector_3> backupMonos = _fractal;

  output << "Nproj, Area, Perimeter, N, Lmax, width, 2d D (Mass Ball), R^2, 2d D (Mass Grid), R^2, 2d D (Perim Grid), R^2, 2d D (Sorensen), R^2, 3d D, 2d Rg, 3d Rg" << endl;

  if(_fractal.empty() || (stablize && _fractal.size() < 3))
  {
    _facets.clear();
    return;
  }

  while(success < num_trials && attempts < max_attempts)
  {
    attempts++;
    try
    {
      seed = newOrientation = RandomVec();
      if(!stablize || find_stable_vector(seed, newOrientation))
      {
        rotate_newZ(newOrientation);

        Micrograph micro(*this);

        pair<double, double> dim = micro.Df();
        pair<double, double> perDf = micro.perdf(); //Sorensen
        pair<double, double> dim_grid = micro.Df_grid();
        pair<double, double> perimDf_grid = micro.perimeterDf_grid();

        double length = 0.0, width = 0.0;
        micro.dimensions(length, width);

        output << micro.Nproj() << ", ";            // Nproj
        output << micro.Area() << ", ";             // Area
        output << micro.Perimeter() << ", ";
        output << _fractal.size() << ", ";          // N
        output << length << ", ";                   // Lmax
        output << width << ", ";                    // Width based on length
        output << dim.first << ", ";                // 2d Df (Box Counting; Ball or circle)
        output << dim.second << ", ";               // R-squared (of above)

        output << dim_grid.first << ", ";           // 2d Df (Box Count; Grid)
        output << dim_grid.second << ", ";          // R-squared (of above)
        output << perimDf_grid.first << ", ";       // 2d Df of perimeter (Box Count; Grid)
        output << perimDf_grid.second << ", ";      // R-squared (of above)

        output << perDf.first << ", ";              // 2d Perimeter Df Sorensen
        output << perDf.second << ", ";             // R-squared (of above)
        output << _Df << ", ";                      // 3d Df
        output << micro.Rg() << ", ";               // 2d Rg
        output << _Rg;                              // 3d Rg
        output << '\n';

        success++;
      }
    }
    catch(int err)
    {
      cerr << "Orientation trial error: " << err << endl;
    }
    catch(...)
    {
      cerr << "Unknown error in orientation trial" << endl;
    }

    // Restore the fractal to the original points after a rotation
    // to avoid compounding floating point errors due to repeated rotations.
    _Rmean = backupCM;
    _fractal = backupMonos;
    box_created = false;
  }

  _facets.clear(); // We don't want these showing up on any viewports as they no longer make sense.
}

// This will rotate vector newZ to the new Z vector.
// This is used after finding a stable orientation.
void Fractal::rotate_newZ( Vector_3 newZ )
{
  Vector_3 Temp;
  double RotMatrix[9];

  VectorToMatrix(newZ, RotMatrix);

  for(vector<Vector_3>::iterator iter = _fractal.begin(); iter != _fractal.end(); ++iter)
  {
    Temp = *iter;

    iter->x = RotMatrix[0] * Temp.x + RotMatrix[1] * Temp.y + RotMatrix[2] * Temp.z;
    iter->y = RotMatrix[3] * Temp.x + RotMatrix[4] * Temp.y + RotMatrix[5] * Temp.z;
    iter->z = RotMatrix[6] * Temp.x + RotMatrix[7] * Temp.y + RotMatrix[8] * Temp.z;
  }

  // Rotate the center.
  Temp = _Rmean;
  _Rmean.x = RotMatrix[0] * Temp.x + RotMatrix[1] * Temp.y + RotMatrix[2] * Temp.z;
  _Rmean.y = RotMatrix[3] * Temp.x + RotMatrix[4] * Temp.y + RotMatrix[5] * Temp.z;
  _Rmean.z = RotMatrix[6] * Temp.x + RotMatrix[7] * Temp.y + RotMatrix[8] * Temp.z;

  for(vector<Vector_3>::iterator iter = _facets.begin(); iter != _facets.end(); ++iter)
  {
    Temp = *iter;

    iter->x = RotMatrix[0] * Temp.x + RotMatrix[1] * Temp.y + RotMatrix[2] * Temp.z;
    iter->y = RotMatrix[3] * Temp.x + RotMatrix[4] * Temp.y + RotMatrix[5] * Temp.z;
    iter->z = RotMatrix[6] * Temp.x + RotMatrix[7] * Temp.y + RotMatrix[8] * Temp.z;
  }

  box_created = false;
}

/////////////////////////////
//EXPERIMENTAL CODE BEGIN
/////////////////////////////

// Find the maximum point in a given direction for the purpose of finding the first facet.
Vector_3& Fractal::max_point(Vector_3 direction)
{
  if(_fractal.empty())
  {
    throw 1;
  }

  Vector_3* maxPoint = NULL;
  double maxVal = 0.0, tempVal = 0.0;

  for(vector<Vector_3>::iterator iter = _fractal.begin(); iter != _fractal.end(); ++iter)
  {
    tempVal = direction * (*iter);
    if(maxPoint == NULL || tempVal > maxVal)
    {
      maxVal = tempVal;
      maxPoint = &(*iter);
    }
  }

  return *maxPoint;
}

Vector_3& Fractal::min_angle_point(Vector_3 head, Vector_3 tail, Vector_3 dir)
{
  Vector_3* minAnglePoint = NULL;
  Vector_3 edge = head - tail;
  if(edge.magnitude() < 1e-12)
  {
    throw 1;
  }
  Vector_3 edgeVec = edge.normalize();

  double maxCosine = 0.0, tempCosine = 0.0;

  for(vector<Vector_3>::iterator iter = _fractal.begin(); iter != _fractal.end(); ++iter)
  {
    if(*iter == head || *iter == tail) continue;

    Vector_3 tempPoint = (*iter - tail);
    tempPoint -= edgeVec * (tempPoint * edgeVec); // Bring it into the plane of interest

    double pmag = tempPoint.magnitude();
    if(pmag < 1e-12) continue;

    tempCosine = (dir * tempPoint) / pmag;

    if(minAnglePoint == NULL || tempCosine >= maxCosine)
    {
      maxCosine = tempCosine;
      minAnglePoint = &(*iter);
    }
  }

  if(minAnglePoint == NULL)
  {
    throw 1;
  }

  return *minAnglePoint;
}

bool Fractal::find_stable_vector( Vector_3 seed, Vector_3 & stableOut )
{
  if(_fractal.size() < 3)
  {
    return false;
  }

  unsigned int count = 1;
  unsigned int maxCount = static_cast<unsigned int>(_fractal.size());

  _facets.clear();

  find_first_facet(_facets, seed);
  count++;

  // Exit and fail if the walk cycles without containing the CM projection.
  while(!cm_proj_in_facet(_facets) && count < maxCount)
  {
    find_next_facet(_facets);
    count++;
  }

  stableOut = last_facet_normal(_facets);

  return count < maxCount;
}

// Debug code. Checks to see if the facet is on the convex hull.
bool Fractal::check_last_facet( vector<Vector_3>& facets )
{
  if(facets.size() < 3 || _fractal.empty())
  {
    return false;
  }

  Vector_3 dir = last_facet_normal(facets); // Remember this is inward
  dir *= -1.0;
  Vector_3 maxPoint = max_point(dir);
  bool facetGood = true;
  for(vector<Vector_3>::iterator iter = facets.end() - 3; iter < facets.end(); ++iter)
  {
    if(maxPoint * dir >= (*iter) * dir + FILTER_DEPTH)
    {
      facetGood = false;
    }
  }

  return facetGood;
}

void Fractal::find_first_facet( vector<Vector_3>& facets, Vector_3 seed )
{
  Vector_3 point1, point2, point3, fakePoint, proj_cm;
  Vector_3 direction;
  point1 = max_point(seed);

  proj_cm = cm() + seed * (point1 * seed - cm() * seed); // project the CM into the plane with the point.
  Vector_3 diff = proj_cm - point1;
  if(diff.magnitude() < 1e-12)
  {
    Vector_3 basis = (std::fabs(seed.x) < 0.9) ? Vector_3(1.0, 0.0, 0.0) : Vector_3(0.0, 1.0, 0.0);
    direction = seed.X(basis).normalize();
  }
  else
  {
    direction = diff.normalize();
  }
  fakePoint = point1 + seed.X(direction); // Create a fake edge

  point2 = min_angle_point(point1, fakePoint, direction);

  Vector_3 initialEdge = (point1 - point2).normalize();
  direction = proj_cm - point2;
  direction -= initialEdge * (initialEdge * direction); // Orthogonalize to the edge.
  if(direction.magnitude() < 1e-12)
  {
    direction = seed - initialEdge * (initialEdge * seed);
  }

  point3 = min_angle_point(point1, point2, direction);

  facets.push_back(point1);
  facets.push_back(point2);
  facets.push_back(point3);
}

void Fractal::find_next_facet( vector<Vector_3>& facets )
{
  if(facets.size() < 3)
  {
    throw 1;
  }

  std::size_t N = facets.size();
  Vector_3 a = facets[N-3], b = facets[N-2], c = facets[N-1];
  Vector_3 avg = (a + b + c) / 3.0;

  Vector_3 edgeBC = (c - b).normalize();
  Vector_3 edgeCA = (a - c).normalize();
  Vector_3 norm = edgeBC.X(edgeCA).normalize();

  Vector_3 proj_cm = cm() + norm * (avg * norm - cm() * norm);

  Vector_3 BC_dir = (proj_cm - b);
  BC_dir = BC_dir - edgeBC * (edgeBC * BC_dir); // Perpendicular direction

  Vector_3 CA_dir = (proj_cm - a);
  CA_dir = CA_dir - edgeCA * (edgeCA * CA_dir); // Perpendicular direction

  double outNormBC = BC_dir.X(edgeBC) * norm;
  double outNormCA = CA_dir.X(edgeCA) * norm;

  Vector_3 newVert;
  if((outNormBC >= 0 && outNormCA <= 0) ||
     (outNormBC >= 0 && outNormCA >= 0 && outNormBC >= outNormCA) ||
     (outNormBC <= 0 && outNormCA <= 0 && outNormBC >= outNormCA))
  {
    newVert = min_angle_point(c, b, BC_dir);

    facets.push_back(b);
    facets.push_back(c);
    facets.push_back(newVert);
  }
  else
  {
    newVert = min_angle_point(c, a, CA_dir);

    facets.push_back(a);
    facets.push_back(c);
    facets.push_back(newVert);
  }
}

Vector_3 Fractal::last_facet_normal( vector<Vector_3> facets )
{
  if(facets.size() < 3)
  {
    throw 1;
  }

  std::size_t N = facets.size();

  Vector_3 avg = (facets[N-1] + facets[N-2] + facets[N-3]) / 3.0;
  Vector_3 a = facets[N-1] - facets[N-3];
  Vector_3 b = facets[N-2] - facets[N-3];

  Vector_3 normal = a.X(b).normalize();

  if(avg * normal > 0.0) normal *= -1.0; // Reverse if it's not an inward normal.

  return normal;
}

bool Fractal::cm_proj_in_facet( vector<Vector_3>& facets )
{
  if(facets.size() < 3)
  {
    return false;
  }

  std::size_t N = facets.size();
  Vector_3 norm = last_facet_normal(facets);
  Vector_3 a = facets[N-1], b = facets[N-2], c = facets[N-3];

  Vector_3 proj_cm = cm() + norm * (norm * a - norm * cm());

  if(std::fabs(tri_area(proj_cm, b, c) +
               tri_area(a, proj_cm, c) +
               tri_area(a, b, proj_cm) -
               tri_area(a, b, c)) < 0.05)
    return true;
  else
    return false;
}

/////////////////////////////
//EXPERIMENTAL CODE END
/////////////////////////////

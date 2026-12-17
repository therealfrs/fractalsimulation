/*
 * fractal.cpp
 * --------
 * By Mark Garro
 * Date: September 06, 2007
 */

#include <algorithm>
#include <cmath>
#include <ctime>
#include <fstream>
#include <iostream>
#include <vector>

#include "settings.h"
#include "fractal.h"
using namespace std;

/* Fractal::create_monomer()
 * -------------------------
 * Corresponds with AddNewMonomer() from the literature.
 * Input: Fractal of size N
 * Output: Fractal of size N+1 such that
 * relevant desired parameters remain static.
 */
bool Fractal::create_monomer()
{
	if(_fractal.empty())
	{
		return add_monomer(0.0, 0.0, 0.0);
	}
	else if(_fractal.size() == 1)
	{
		return add_monomer(create_random_attached_monomer());
	}
	else
	{
		return MonteCarlo();
	}
}

void Fractal::clear()
{
	_fractal.clear();
	points.clear();
	_facets.clear();
	_Rsum.initialize(0.0, 0.0, 0.0);
	_Rsquared = 0.0;
	_Rmean.initialize(0.0, 0.0, 0.0);
	_Rg = 0.0;
	_N = 0;
	box_created = false;
	box_length = 0.0;
	num_parts = 0;
}

/* Fractal::MonteCarlo()
 * ---------------------
 * Try MAX_MONOMER_TRIES random candidate attached monomers and add the one
 * whose resulting radius of gyration is closest to expected_Rg.
 */
bool Fractal::MonteCarlo()
{
	if(_fractal.empty())
	{
		return add_monomer(0.0, 0.0, 0.0);
	}

	double expected_Rg = std::pow(((_N + 1) / _kf), 1.0 / _Df) * _a;

	Vector_3 temp_monomer;
	Vector_3 best_monomer(1000.0, 1000.0, 1000.0);
	double best_Rg = expected_Rg * 1000.0;
	bool found = false;

	for(int j = 0; j < MAX_MONOMER_TRIES; j++)
	{
		temp_monomer = create_random_attached_monomer();
		double temp_Rg = test_rg(temp_monomer);

		if(!found || std::fabs(temp_Rg - expected_Rg) < std::fabs(best_Rg - expected_Rg))
		{
			found = true;
			best_Rg = temp_Rg;
			best_monomer = temp_monomer;
		}
	}

	if(!found)
	{
		return false;
	}
	return add_monomer(best_monomer);
}

//See how adding `monomer' would affect the radius of gyration.
double Fractal::test_rg(Vector_3 monomer)
{
  Vector_3 temp_Rmean = (_Rsum + monomer) / (_N + 1);
  double temp_Rsquared = _Rsquared + monomer * monomer;
  double variance = temp_Rsquared / (_N + 1) - (temp_Rmean * temp_Rmean);

  return std::sqrt(std::max(0.0, variance));
}

//This updates _Rg from the maintained sum of Radii and R^2
void Fractal::parameter_update()
{
  _N = static_cast<int>(_fractal.size());
  if(_N == 0)
  {
    _Rmean.initialize(0.0, 0.0, 0.0);
    _Rg = 0.0;
    return;
  }
  _Rmean = _Rsum / _N;
  double variance = _Rsquared / _N - (_Rmean * _Rmean);
  _Rg = std::sqrt(std::max(0.0, variance)); //Formula for standard deviation
}

//This will update the R_g and other parameters of the fractal from scratch
void Fractal::parameter_update_complete()
{
	double Rg_sum = 0.0;

	_N = static_cast<int>(_fractal.size());
	_Rsum.initialize(0.0, 0.0, 0.0);
	_Rsquared = 0.0;
	box_created = false;

	if(_N == 0)
	{
		_Rmean.initialize(0.0, 0.0, 0.0);
		_Rg = 0.0;
		return;
	}

	for(vector<Vector_3>::iterator iter = _fractal.begin(); iter != _fractal.end(); ++iter)
	{
	  _Rsum += *iter;
	  _Rsquared += (*iter) * (*iter);
	}
	_Rmean = _Rsum / _N;

	for(vector<Vector_3>::const_iterator iter = _fractal.begin(); iter != _fractal.end(); ++iter)
	{
		Rg_sum += _Rmean.square_difference(*iter);
	}
	_Rg = std::sqrt(std::max(0.0, Rg_sum / _N));
}

//Return the last monomer added.
Vector_3 Fractal::return_last()
{
	if(_fractal.empty()) return Vector_3(0.0, 0.0, 0.0);
	return _fractal.back();
}

//Obtain a random monomer from the agglomerate
Vector_3 Fractal::random_monomer()
{
	if(_fractal.empty()) return Vector_3(0.0, 0.0, 0.0);
	return _fractal[static_cast<std::size_t>(std::rand()) % _fractal.size()];
}

//Create a monomer and attach it randomly to the fractal such that it doesn't overlap beyond the accepted parameter.
Vector_3 Fractal::create_random_attached_monomer()
{
  if(_fractal.empty())
  {
    return Vector_3(0.0, 0.0, 0.0);
  }

  Vector_3 a_center, new_monomer;
  const int max_attempts = 100000;
  int attempts = 0;

  do
  {
	new_monomer = RandomVec();      //Get a randomly distributed unit vector for where to attach the next monomer.
	a_center = random_monomer();    //Pick a random monomer to attach to.
	new_monomer *= 2.0 * _a * _oL;  //Grow the unit vector to twice the monomer radius
	new_monomer += a_center;        //Translate the vector/monomer to the location of the new center.
	attempts++;
  } while( overlap(new_monomer) && attempts < max_attempts );

  return new_monomer; //Return this random monomer
}

//Add a monomer as below, but through coordinates rather than a Vector_3 class.
bool Fractal::add_monomer(GLdouble x, GLdouble y, GLdouble z)
{
	Vector_3 new_monomer(x, y, z);
	return add_monomer(new_monomer);
}

//Add a monomer, and the associated value of R's sum.
bool Fractal::add_monomer(Vector_3 new_monomer)
{
  _fractal.push_back(new_monomer);
  _Rsum += new_monomer;
  _Rsquared += new_monomer * new_monomer;
  box_created = false;

  parameter_update();

  return true;
}

//Remove the last monomer, and the associated value of R's sum.
void Fractal::remove_last()
{
  if(_fractal.empty()) return;

  Vector_3 lastMonomer = _fractal.back();
  _fractal.pop_back();

  _Rsum -= lastMonomer;
  _Rsquared -= lastMonomer * lastMonomer;
  box_created = false;

  parameter_update();
}

/* Returns true if monomers overlap */
bool Fractal::overlap(const Vector_3 & monomer)
{
	for(vector<Vector_3>::const_iterator iter = _fractal.begin(); iter != _fractal.end(); ++iter)
	{
		if(monomer.distance(*iter) < (2.0 * _a * _oL - 0.01))
		{
			return true; //There was an overlap
		}
	}

	return false;
}

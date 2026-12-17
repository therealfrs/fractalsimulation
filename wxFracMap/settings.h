/*
 * settings.h
 * --------
 * By Mark Garro and Shammah Chancellor
 * Date: September 06, 2007
 */

#ifndef WXFRACMAP_SETTINGS_H
#define WXFRACMAP_SETTINGS_H

#include <cmath>
#include <cstdlib>
#include <ctime>
#include <vector>

typedef float GLfloat;
typedef double GLdouble;

//Local Headers

#include "Vector_2.h"
#include "Vector_3.h"
#include "LinRegression.h"

// Program Parameters
const double MEAN_RADIUS = 1.0;
const double EPSILON = 0.05;
const double FRACTAL_DIMENSION = 1.82;
const double PREFACTOR = 1.19;
const int MAX_MONOMER_TRIES = 1000;
const int PRECISION = 40;
const int NUM_COLORS = 8;

const double PI = 3.14159265358979323846;

const int PARTS_PER_RADIUS = 10;
const double FILTER_DEPTH = MEAN_RADIUS;
#endif

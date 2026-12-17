/*
 * Vector_3.cpp
 * --------
 * By Mark Garro
 * Date: September 06, 2007
 */

#include <algorithm>
#include <cmath>
#include <cstdlib>

#include "settings.h"
#include "Vector_3.h"

const Vector_3 Vector_3::_center = Vector_3(0,0,0);

double tri_area(const Vector_3 & pt1, const Vector_3 & pt2, const Vector_3 & pt3)
{
  Vector_3 a = pt2 - pt1;
  Vector_3 b = pt3 - pt1;

  return 0.5 * a.X(b).magnitude();
}

double Vector_3::operator*(const Vector_3 & rhs) const
{
  return x*rhs.x + y*rhs.y + z*rhs.z;
}

Vector_3 Vector_3::X(const Vector_3 & rhs) const
{
  return Vector_3(y*rhs.z - z*rhs.y, z*rhs.x - x*rhs.z, x*rhs.y - y*rhs.x);
}

void RandomQuat( double Quat[] )
{
  double u1 = (double)std::rand() / RAND_MAX;
  double u2 = (double)std::rand() / RAND_MAX;
  double u3 = (double)std::rand() / RAND_MAX;

  double r1 = std::sqrt(std::max(0.0, 1.0 - u1));
  double r2 = std::sqrt(std::max(0.0, u1));

  Quat[0] = r1 * std::sin(2.0 * PI * u2);
  Quat[1] = r1 * std::cos(2.0 * PI * u2);
  Quat[2] = r2 * std::sin(2.0 * PI * u3);
  Quat[3] = r2 * std::cos(2.0 * PI * u3);
}

Vector_3 RandomVec( )
{
  double u1 = (double)std::rand() / RAND_MAX;
  double u2 = (double)std::rand() / RAND_MAX;

  // 1 - (2*u2 - 1)^2 == 4*u2 - 4*u2*u2
  double rho = std::sqrt(std::max(0.0, 4.0 * u2 - 4.0 * u2 * u2));
  return Vector_3(rho * std::sin(2.0 * PI * u1),
                  rho * std::cos(2.0 * PI * u1),
                  (2.0 * u2 - 1.0));
}

void QuatToMatrix( const double Quat[], double Matrix[] ) //4 and 9 respectively
{
  //w i j k
  double a = Quat[0], b = Quat[1], c = Quat[2], d = Quat[3];

  Matrix[ 0 ] = a*a + b*b - c*c - d*d;
  Matrix[ 1 ] = 2*b*c - 2*a*d;
  Matrix[ 2 ] = 2*a*c + 2*b*d;

  Matrix[ 0 + 3 ] = 2*a*d + 2*b*c;
  Matrix[ 1 + 3 ] = a*a - b*b + c*c - d*d;
  Matrix[ 2 + 3 ] = 2*c*d - 2*a*b;

  Matrix[ 0 + 6 ] = 2*b*d - 2*a*c;
  Matrix[ 1 + 6 ] = 2*a*b + 2*c*d;
  Matrix[ 2 + 6 ] = a*a - b*b - c*c + d*d;
}

void VectorToMatrix( const Vector_3 newZ, double RotMatrix[] )
{
  // Details at: http://inside.mines.edu/~gmurray/ArbitraryAxisRotation/ArbitraryAxisRotation.html
  double inNorm = newZ.magnitude();
  if (inNorm == 0.0) {
    for (int i = 0; i < 9; i++) RotMatrix[i] = 0.0;
    RotMatrix[0] = RotMatrix[4] = RotMatrix[8] = 1.0;
    return;
  }

  Vector_3 u = newZ / inNorm;
  Vector_3 zAxis(0.0, 0.0, 1.0);
  Vector_3 cross = u.X(zAxis);
  double sina = cross.magnitude();
  double cosa = u * zAxis;

  if (sina < 1e-12) {
    // Parallel or anti-parallel to Z axis: use a proper rotation (det = +1).
    for (int i = 0; i < 9; i++) RotMatrix[i] = 0.0;
    if (cosa >= 0.0) {
      RotMatrix[0] = RotMatrix[4] = RotMatrix[8] = 1.0;
    } else {
      // 180-degree rotation around X axis maps (0, 0, -1) -> (0, 0, 1).
      RotMatrix[0] = 1.0;
      RotMatrix[4] = -1.0;
      RotMatrix[8] = -1.0;
    }
    return;
  }

  Vector_3 axis = cross / sina;
  double a = std::atan2(sina, cosa);
  double half_sin = std::sin(a / 2.0);
  double RotQuat[4] = {
    std::cos(a / 2.0),
    axis.x * half_sin,
    axis.y * half_sin,
    axis.z * half_sin
  };
  QuatToMatrix(RotQuat, RotMatrix);
}

void Vector_3::initialize(double _x, double _y, double _z)
{
  x = _x;
  y = _y;
  z = _z;
}

double Vector_3::magnitude() const
{
  return std::sqrt(x*x + y*y + z*z);
}

Vector_3 Vector_3::normalize() const
{
  double norm = magnitude();
  if (norm == 0.0) {
    return Vector_3(0.0, 0.0, 0.0);
  }
  return Vector_3(x/norm, y/norm, z/norm);
}

double Vector_3::distance(const Vector_3 & pt2) const
{
  return std::sqrt(square_difference(pt2));
}

double Vector_3::square_difference(const Vector_3 & pt2) const
{
  double x1 = x - pt2.x;
  double y1 = y - pt2.y;
  double z1 = z - pt2.z;

  return (x1*x1 + y1*y1 + z1*z1);
}

Vector_3 Vector_3::operator+(const Vector_3 & rhs) const
{
  return Vector_3(this->x + rhs.x, this->y + rhs.y, this->z + rhs.z);
}

Vector_3 Vector_3::operator-(const Vector_3 & rhs) const
{
  return Vector_3(this->x - rhs.x, this->y - rhs.y, this->z - rhs.z);
}

Vector_3 Vector_3::operator/(double den) const
{
  if (den == 0.0) return *this;

  return Vector_3(this->x / den, this->y / den, this->z / den);
}

Vector_3 Vector_3::operator*(const double scalar) const
{
  return Vector_3(x*scalar, y*scalar, z*scalar);
}

Vector_3& Vector_3::operator+=(const Vector_3 & rhs)
{
  this->x += rhs.x;
  this->y += rhs.y;
  this->z += rhs.z;

  return *this;
}

Vector_3& Vector_3::operator-=(const Vector_3 & rhs)
{
  this->x -= rhs.x;
  this->y -= rhs.y;
  this->z -= rhs.z;

  return *this;
}

Vector_3 & Vector_3::operator/=(const double scalar)
{
  if (scalar == 0.0) return *this;
  x /= scalar;
  y /= scalar;
  z /= scalar;

  return *this;
}

Vector_3 & Vector_3::operator*=(const double scalar)
{
  x *= scalar;
  y *= scalar;
  z *= scalar;

  return *this;
}

bool Vector_3::operator==(const Vector_3 & b) const
{
  return (x == b.x && y == b.y && z == b.z);
}

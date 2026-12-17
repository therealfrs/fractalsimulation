/*
 *  Vector_2.cpp
 *  wxFracMap
 *
 *  Created by eluusive on 06/03/2009.
 *  Copyright 2009 University Of Neveda, Reno. All rights reserved.
 *
 */

#include <cmath>
#include "Vector_2.h"

const Vector_2 Vector_2::_center = Vector_2(0,0);

void Vector_2::initialize(double _x, double _y)
{
	x = _x;
	y = _y;
}

double Vector_2::operator*(const Vector_2 & rhs) const
{
  return x*rhs.x + y*rhs.y;
}

double Vector_2::X(const Vector_2 & rhs) const
{
  return x*rhs.y - y*rhs.x;
}

double Vector_2::magnitude() const
{
	return std::sqrt(x*x + y*y);
}

Vector_2 Vector_2::normalize() const
{
	double norm = magnitude();
	if (norm == 0.0) {
		return Vector_2(0.0, 0.0);
	}
	return Vector_2(x/norm, y/norm);
}

double Vector_2::distance(const Vector_2 & pt2) const
{
	return std::sqrt(square_difference(pt2));
}

double Vector_2::square_difference(const Vector_2 & pt2) const
{
	double x1 = x - pt2.x;
	double y1 = y - pt2.y;

	return (x1*x1 + y1*y1);
}

Vector_2 Vector_2::operator+(const Vector_2 & rhs) const
{
	return Vector_2(this->x + rhs.x, this->y + rhs.y);
}

Vector_2 Vector_2::operator-(const Vector_2 & rhs) const
{
	return Vector_2(this->x - rhs.x, this->y - rhs.y);
}

Vector_2 Vector_2::operator/(double den) const
{
	if (den == 0.0) return *this;

	return Vector_2(this->x / den, this->y / den);
}

Vector_2 Vector_2::operator*(const double scalar) const
{
	return Vector_2(x*scalar, y*scalar);
}

Vector_2& Vector_2::operator+=(const Vector_2 & rhs)
{
	this->x += rhs.x;
	this->y += rhs.y;

	return *this;
}

Vector_2& Vector_2::operator-=(const Vector_2 & rhs)
{
	this->x -= rhs.x;
	this->y -= rhs.y;

	return *this;
}

Vector_2 & Vector_2::operator/=(const double scalar)
{
	if (scalar == 0.0) return *this;
	x /= scalar;
	y /= scalar;

	return *this;
}

Vector_2 & Vector_2::operator*=(const double scalar)
{
	x *= scalar;
	y *= scalar;

	return *this;
}

bool Vector_2::operator==(const Vector_2 & b) const
{
	return (x == b.x && y == b.y);
}

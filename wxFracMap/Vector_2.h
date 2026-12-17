/*
 *  Vector_2.h
 *  wxFracMap
 *
 *  Created by eluusive on 06/03/2009.
 *  Copyright 2009 University Of Neveda, Reno. All rights reserved.
 *
 */

#ifndef WXFRACMAP_VECTOR_2_H
#define WXFRACMAP_VECTOR_2_H

class Vector_2 {
public:
	Vector_2(double _x, double _y) : x(_x), y(_y) {}
	Vector_2() : x(0), y(0) {}
	Vector_2(const Vector_2 &) = default;
	~Vector_2() = default;

	void initialize(double _x, double _y);

	double distance(const Vector_2 & pt2) const;
	double square_difference(const Vector_2 & target) const;
	double magnitude() const;
	Vector_2 normalize() const;

	Vector_2 operator-(const Vector_2 & rhs) const;
	Vector_2 operator+(const Vector_2 & rhs) const;
	Vector_2 operator/(double den) const;
	Vector_2 operator*(double mult) const;

	double operator*(const Vector_2 & rhs) const;
	double X(const Vector_2 & rhs) const;

	Vector_2& operator-=(const Vector_2 & rhs);
	Vector_2& operator+=(const Vector_2 & rhs);
	Vector_2& operator/=(double den);
	Vector_2& operator*=(double mult);

	Vector_2 & operator=(const Vector_2 & o) = default;
	bool operator==(const Vector_2 & b) const;

	double x, y;

	static Vector_2 center() { return _center; }
private:
	static const Vector_2 _center;
};

#endif

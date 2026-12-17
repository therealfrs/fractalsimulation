/*
 *  LinRegression.h
 *  wxFracMap
 *
 *  Created by Shammah Chancellor and Mark Garro on 18/05/2009.
 *  Copyright 2009 University Of Neveda, Reno. All rights reserved.
 *
 */

#ifndef WXFRACMAP_LINREGRESSION_H
#define WXFRACMAP_LINREGRESSION_H

#include <cmath>
#include <cstddef>
#include <vector>

template<class X, class Y>
class LinRegression
  {
  public:
	LinRegression() : set(false), Sxx(0.0), Syy(0.0), Sxy(0.0), xbar(0.0), ybar(0.0) {}
	~LinRegression() = default;

	double slope()
	{
	  if(!set) regress();
	  if(Sxx == 0.0) return 0.0;

	  return Sxy / Sxx;
	}
	double Rsquared()
	{
	  if(!set) regress();
	  double denom = Sxx * Syy;
	  if(denom <= 0.0) return 0.0;

	  return (Sxy * Sxy) / denom;
	}
	double intercept()
	{
	  if(!set) regress();

	  return ybar - slope() * xbar;
	}

	void regress()
	{
	  set = true;
	  Sxx = 0.0;
	  Syy = 0.0;
	  Sxy = 0.0;
	  xbar = 0.0;
	  ybar = 0.0;

	  // Malformed or insufficient data.
	  if(x.size() != y.size() || x.size() < 2)
	  {
		return;
	  }

	  for(std::size_t i = 0; i < x.size(); i++)
	  {
		xbar += x[i];
		ybar += y[i];
	  }

	  xbar /= static_cast<double>(x.size());
	  ybar /= static_cast<double>(y.size());

	  for(std::size_t i = 0; i < x.size(); i++)
	  {
		double dx = x[i] - xbar;
		double dy = y[i] - ybar;
		Sxx += dx * dx;
		Syy += dy * dy;
		Sxy += dx * dy;
	  }
	}

	void add_x(X new_x) { x.push_back(new_x); set = false; }
	void add_y(Y new_y) { y.push_back(new_y); set = false; }

	bool set;

  private:
	std::vector<X> x;
	std::vector<Y> y;
	double Sxx, Syy, Sxy;
	double xbar, ybar;

  };

#endif

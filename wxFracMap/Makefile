## Makefile for fractal and batchimage

CXX		?= g++
CXXFLAGS	?= -std=c++17 -Wall -Wextra -pedantic -O2 -g
DEPFLAGS	= -MMD -MP
ALL_CXXFLAGS	= $(CXXFLAGS) $(DEPFLAGS)
LDFLAGS		?=

EXE		= fractal
BATCH		= batchimage

SRC		= 3dstructure.cpp fractal.cpp main.cpp micrograph.cpp orientation.cpp sorensenDf.cpp boxcountDf.cpp Vector_3.cpp Vector_2.cpp
OBJ		= $(SRC:.cpp=.o)

BATCHSRC	= imagejComp.cpp micrograph.cpp sorensenDf.cpp boxcountDf.cpp Vector_2.cpp Vector_3.cpp
BATCHOBJ	= $(BATCHSRC:.cpp=.o)

DEPS		= $(sort $(OBJ:.o=.d) $(BATCHOBJ:.o=.d))

.PHONY: default all clean

default: all

all: $(EXE) $(BATCH)

%.o: %.cpp
	$(CXX) $(ALL_CXXFLAGS) -c $< -o $@

$(EXE): $(OBJ)
	$(CXX) $(CXXFLAGS) $(LDFLAGS) -o $@ $(OBJ)

$(BATCH): $(BATCHOBJ)
	$(CXX) $(CXXFLAGS) $(LDFLAGS) -o $@ $(BATCHOBJ)

clean:
	rm -f $(EXE) $(BATCH) a.out core $(OBJ) $(BATCHOBJ) $(DEPS)

-include $(DEPS)

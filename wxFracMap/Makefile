## Makefile for fractal, batchimage, and C++ unit/integration tests

CXX		?= g++
CXXFLAGS	?= -std=c++17 -Wall -Wextra -pedantic -O2 -g
DEPFLAGS	= -MMD -MP
ALL_CXXFLAGS	= $(CXXFLAGS) $(DEPFLAGS)
LDFLAGS		?=

EXE		= fractal
BATCH		= batchimage
TEST_BIN	= ../tests/cpp/test_runner

CORE_SRC	= 3dstructure.cpp fractal.cpp micrograph.cpp orientation.cpp sorensenDf.cpp boxcountDf.cpp Vector_3.cpp Vector_2.cpp
CORE_OBJ	= $(CORE_SRC:.cpp=.o)

SRC		= main.cpp $(CORE_SRC)
OBJ		= $(SRC:.cpp=.o)

BATCHSRC	= imagejComp.cpp micrograph.cpp sorensenDf.cpp boxcountDf.cpp Vector_2.cpp Vector_3.cpp
BATCHOBJ	= $(BATCHSRC:.cpp=.o)

TEST_SRC	= ../tests/cpp/test_main.cpp
TEST_OBJ	= $(TEST_SRC:.cpp=.o)

DEPS		= $(sort $(OBJ:.o=.d) $(BATCHOBJ:.o=.d) $(TEST_OBJ:.o=.d))

.PHONY: default all clean test

default: all

all: $(EXE) $(BATCH)

%.o: %.cpp
	$(CXX) $(ALL_CXXFLAGS) -c $< -o $@

../tests/cpp/%.o: ../tests/cpp/%.cpp
	$(CXX) $(ALL_CXXFLAGS) -I. -c $< -o $@

$(EXE): $(OBJ)
	$(CXX) $(CXXFLAGS) $(LDFLAGS) -o $@ $(OBJ)

$(BATCH): $(BATCHOBJ)
	$(CXX) $(CXXFLAGS) $(LDFLAGS) -o $@ $(BATCHOBJ)

$(TEST_BIN): $(TEST_OBJ) $(CORE_OBJ)
	$(CXX) $(CXXFLAGS) $(LDFLAGS) -o $@ $(TEST_OBJ) $(CORE_OBJ)

test: $(EXE) $(BATCH) $(TEST_BIN)
	$(TEST_BIN)

clean:
	rm -f $(EXE) $(BATCH) $(TEST_BIN) a.out core $(OBJ) $(BATCHOBJ) $(TEST_OBJ) $(DEPS)

-include $(DEPS)

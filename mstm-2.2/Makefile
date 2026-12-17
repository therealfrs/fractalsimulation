# Makefile for MSTM v2.2 (Multiple Sphere T-Matrix)
# Serial build: make
# MPI parallel build: make mpi
# Clean build artifacts: make clean

ifeq ($(origin FC),default)
FC := gfortran
endif
MPIFC ?= mpif90

BASE_FFLAGS = -O2 -ffree-line-length-none -Wall -Wno-unused-variable -Wno-unused-dummy-argument
ALLOW_ARG_MISMATCH := $(shell $(FC) -fallow-argument-mismatch -x f95 -fsyntax-only /dev/null >/dev/null 2>&1 && echo -fallow-argument-mismatch)
MPI_ALLOW_ARG_MISMATCH := $(shell $(MPIFC) -fallow-argument-mismatch -x f95 -fsyntax-only /dev/null >/dev/null 2>&1 && echo -fallow-argument-mismatch)

FFLAGS ?= $(BASE_FFLAGS) $(ALLOW_ARG_MISMATCH)
MPI_FFLAGS ?= $(BASE_FFLAGS) $(MPI_ALLOW_ARG_MISMATCH)

TARGET = mstm.out
COMMON_OBJS = mstm-intrinsics.o mstm-modules-v2.2.o mstm-main-v2.2.o
SERIAL_OBJS = mpidefs-serial.o $(COMMON_OBJS)
MPI_SRCS = mpidefs-parallel.f90 mstm-intrinsics.f90 mstm-modules-v2.2.f90 mstm-main-v2.2.f90

.PHONY: all serial mpi clean

all: serial

serial: $(TARGET)

$(TARGET): $(SERIAL_OBJS)
	$(FC) $(FFLAGS) -o $@ $(SERIAL_OBJS)

mpidefs-serial.o: mpidefs-serial.f90
	$(FC) $(FFLAGS) -c $< -o $@

mstm-intrinsics.o: mstm-intrinsics.f90
	$(FC) $(FFLAGS) -c $< -o $@

mstm-modules-v2.2.o: mstm-modules-v2.2.f90 mpidefs-serial.o mstm-intrinsics.o
	$(FC) $(FFLAGS) -c $< -o $@

mstm-main-v2.2.o: mstm-main-v2.2.f90 mpidefs-serial.o mstm-intrinsics.o mstm-modules-v2.2.o
	$(FC) $(FFLAGS) -c $< -o $@

mpi:
	rm -f *.o *.mod $(TARGET)
	$(MPIFC) $(MPI_FFLAGS) -c mpidefs-parallel.f90 -o mpidefs-parallel.o
	$(MPIFC) $(MPI_FFLAGS) -c mstm-intrinsics.f90 -o mstm-intrinsics.o
	$(MPIFC) $(MPI_FFLAGS) -c mstm-modules-v2.2.f90 -o mstm-modules-v2.2.o
	$(MPIFC) $(MPI_FFLAGS) -c mstm-main-v2.2.f90 -o mstm-main-v2.2.o
	$(MPIFC) $(MPI_FFLAGS) -o $(TARGET) mpidefs-parallel.o mstm-intrinsics.o mstm-modules-v2.2.o mstm-main-v2.2.o

clean:
	rm -f *.o *.mod $(TARGET)

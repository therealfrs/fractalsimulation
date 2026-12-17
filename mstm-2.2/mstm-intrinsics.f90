      module intrinsics
!
! compiler-independent standard Fortran 95/2003 intrinsic wrappers.
!
!
!  original: 15 January 2011
!  modernized for Fortran 2003 / gfortran compatibility

      implicit none
      contains
!
!   system CPU clock
!
         real function mytime()
         implicit none
         call cpu_time(mytime)
         end function mytime

!
!   flush output buffer for print unit i
!
         subroutine flush(i)
         implicit none
         integer :: i
         flush(i)
         end subroutine flush

!
!   number of command-line arguments
!
         integer function mstm_nargs()
         implicit none
         mstm_nargs=command_argument_count()
         end function mstm_nargs

!
!   command line argument retrieval
!
         subroutine mstm_getarg(char)
         implicit none
         character(*) :: char
         call get_command_argument(1,char)
         end subroutine mstm_getarg

      end module intrinsics

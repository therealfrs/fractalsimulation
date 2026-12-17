cmake_minimum_required(VERSION 3.16)
project(fractal_viewer LANGUAGES C CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

enable_testing()

add_library(fractal_loader STATIC
  fractal_loader.cpp
  fractal_loader.h
)
target_include_directories(fractal_loader PUBLIC ${CMAKE_CURRENT_SOURCE_DIR})
if(CMAKE_CXX_COMPILER_ID MATCHES "GNU|Clang")
  target_compile_options(fractal_loader PRIVATE -Wall -Wextra -Wpedantic)
endif()

add_executable(fractal_loader_test tests/fractal_loader_test.cpp)
target_link_libraries(fractal_loader_test PRIVATE fractal_loader)
target_compile_definitions(fractal_loader_test PRIVATE
  FRACTAL_REPO_ROOT="${CMAKE_CURRENT_SOURCE_DIR}/.."
)
if(CMAKE_CXX_COMPILER_ID MATCHES "GNU|Clang")
  target_compile_options(fractal_loader_test PRIVATE -Wall -Wextra -Wpedantic)
endif()
add_test(NAME fractal_loader_test COMMAND fractal_loader_test)

find_package(raylib QUIET)
if(NOT raylib_FOUND)
  include(FetchContent)
  FetchContent_Declare(
    raylib
    URL https://github.com/raysan5/raylib/archive/refs/tags/5.5.tar.gz
    DOWNLOAD_EXTRACT_TIMESTAMP TRUE
  )
  set(BUILD_EXAMPLES OFF CACHE BOOL "" FORCE)
  set(BUILD_GAMES OFF CACHE BOOL "" FORCE)
  FetchContent_MakeAvailable(raylib)
endif()

add_executable(fractal-viewer main.cpp)
target_link_libraries(fractal-viewer PRIVATE fractal_loader raylib)
if(UNIX AND NOT APPLE)
  target_link_libraries(fractal-viewer PRIVATE m pthread dl)
endif()
if(CMAKE_CXX_COMPILER_ID MATCHES "GNU|Clang")
  target_compile_options(fractal-viewer PRIVATE -Wall -Wextra -Wpedantic)
endif()

cmake_minimum_required(VERSION 3.20)
project(odysseus_matching_engine LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

add_executable(odysseus_engine src/main.cpp)
target_include_directories(odysseus_engine PRIVATE include)

enable_testing()
add_executable(odysseus_engine_tests tests/order_book_tests.cpp)
target_include_directories(odysseus_engine_tests PRIVATE include)
add_test(NAME odysseus_engine_tests COMMAND odysseus_engine_tests)

add_executable(odysseus_benchmark bench/benchmark.cpp)
target_include_directories(odysseus_benchmark PRIVATE include)

if(MSVC)
  target_compile_options(odysseus_engine PRIVATE /W4 /permissive-)
else()
  target_compile_options(odysseus_engine PRIVATE -Wall -Wextra -Wpedantic -Wconversion)
endif()

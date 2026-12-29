# sherpa-onnx's bundled Windows native archives are built with /MT.
# whisper.cpp must use the same runtime. Apply CMP0091 before the CMake project
# initializes its language toolchains, then force the CRT selection for every
# configuration (including Cargo's debug test build).
cmake_policy(SET CMP0091 NEW)
set(CMAKE_MSVC_RUNTIME_LIBRARY "MultiThreaded" CACHE STRING "MSVC runtime" FORCE)

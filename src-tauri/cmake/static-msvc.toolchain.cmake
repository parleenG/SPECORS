# sherpa-onnx's bundled Windows native archives are built with /MT.
# whisper.cpp's older CMake project predates CMP0091 and otherwise defaults
# to /MD. Set the policy before project() and force the same CRT for every
# configuration so the two native dependencies can be linked safely.
set(CMAKE_POLICY_DEFAULT_CMP0091 NEW)
set(CMAKE_MSVC_RUNTIME_LIBRARY "MultiThreaded")

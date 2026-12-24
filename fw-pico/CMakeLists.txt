# SPDX-License-Identifier: Apache-2.0
cmake_minimum_required(VERSION 3.13)

set(PICO_BOARD pico2_w CACHE STRING "Board type")
if(NOT PICO_SDK_PATH)
    set(PICO_SDK_PATH $ENV{PICO_SDK_PATH})
endif()
if(NOT PICO_SDK_PATH)
    message(FATAL_ERROR "Set PICO_SDK_PATH to a Pico SDK checkout")
endif()
include(${PICO_SDK_PATH}/external/pico_sdk_import.cmake)

project(ledcraft_pico C CXX ASM)
set(CMAKE_C_STANDARD 11)
pico_sdk_init()

set(LEDCRAFT_VERSION "0.1.0" CACHE STRING "Firmware version")

# craftcore: the line protocol on USB, TCP and Bluetooth, identity, Wi-Fi settings and firmware update, shared by
# every Hardcraft adapter. Fetched at a pinned commit; -DCRAFTCORE_PATH=/path/to/craftcore uses a local checkout.
set(CRAFTCORE_COMMIT "267f4265ca5f0aaee2a9e11cff0e9b415ad709c8" CACHE STRING "craftcore commit to build against")
if(NOT CRAFTCORE_PATH)
    include(FetchContent)
    FetchContent_Declare(craftcore GIT_REPOSITORY https://github.com/hardcraft-ai/craftcore.git GIT_TAG ${CRAFTCORE_COMMIT})
    FetchContent_MakeAvailable(craftcore)
    set(CRAFTCORE_PATH ${craftcore_SOURCE_DIR})
endif()
include(${CRAFTCORE_PATH}/fw-pico/craftcore.cmake)

add_executable(ledcraft-pico src/main.c lamp/lamp.c)
target_include_directories(ledcraft-pico PRIVATE src lamp)
target_compile_definitions(ledcraft-pico PRIVATE
    USBD_MANUFACTURER="Hardcraft"
    USBD_PRODUCT="LedCraft"
    CYW43_HOST_NAME="ledcraft"
)
target_compile_options(ledcraft-pico PRIVATE -Wall -Wextra -Wno-unused-parameter
    $<$<COMPILE_LANGUAGE:C>:-include${CMAKE_CURRENT_LIST_DIR}/src/sntp_time.h>)
craft_firmware(ledcraft-pico VERSION ${LEDCRAFT_VERSION})
if(PICO_CYW43_SUPPORTED)
    target_link_libraries(ledcraft-pico pico_lwip_sntp)
endif()

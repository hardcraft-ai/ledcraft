// SPDX-License-Identifier: Apache-2.0
// Included before everything else: where lwIP's SNTP client puts the time it gets
#pragma once
#include <stdint.h>
void clock_set_unix(uint32_t seconds);
#define SNTP_SERVER_DNS 1
#define SNTP_SET_SYSTEM_TIME(sec) clock_set_unix(sec)

// SPDX-License-Identifier: Apache-2.0
// What the lamp does, without any hardware in it: the day's curve of every channel, a slow start for new animals and
// plants, the moon, and what heat takes away. Runs on a host, where test/test_lamp.c tries it.
// Levels are 0 to 10000: hundredths of a per cent of the channel's full current.
#pragma once
#include <stdbool.h>
#include <stdint.h>

#define LAMP_CHANNELS 8
#define LAMP_POINTS   12
#define LAMP_FULL     10000
#define LAMP_SENSORS  8
#define LAMP_FANS     2

typedef struct {
    uint16_t minute;                    // of the day, 0 to 1439
    uint16_t level[LAMP_CHANNELS];
} lamp_point_t;

// How a level becomes a duty of the pin, 0 to 65535: `off` at level 0, else from `lo` to `hi`. A driver with an analog
// input behind a filter has a dead band below `lo`; one with an inverted input has lo above hi.
typedef struct {
    uint32_t hz;                        // 0: no such channel
    uint16_t off, lo, hi;
} lamp_output_t;

typedef struct {
    lamp_output_t out[LAMP_CHANNELS];
    uint8_t points;
    lamp_point_t point[LAMP_POINTS];    // in order of time
    int16_t utc_offset;                 // minutes. No summer time: animals do not keep it
    uint32_t ramp_start;                // unix time the slow start began; 0: none
    uint16_t ramp_days, ramp_from;      // from this share of the curve (0 to 10000) to all of it
    uint8_t moon_channel;               // 1 to 8; 0: no moonlight
    uint16_t moon_level;                // at full moon
    int16_t warm, hot;                  // tenths of a degree at the LED board: starts to dim, reaches `hot_level`
    uint16_t hot_level;                 // also what is allowed when the sensor is broken
    uint8_t sensors;                    // thermometers, 1 to 8: one on each LED board, by the analog switch
    uint8_t fans;                       // 0 to 2, all at one speed
    int16_t fan_from, fan_full;         // tenths of a degree at the LED board: they start, and run at full speed
    uint16_t no_clock;                  // share of the curve's highest levels while the time is not known
} lamp_config_t;

#define LAMP_NO_SENSOR (-32768)

void lamp_defaults(lamp_config_t *c);
const char *lamp_check(const lamp_config_t *c);             // NULL if sound, else what is wrong
// Adds a point or replaces the one of the same minute. False: full.
bool lamp_point_set(lamp_config_t *c, const lamp_point_t *p);

uint16_t lamp_curve(const lamp_config_t *c, int ch, uint32_t second_of_day);
uint16_t lamp_ramp(const lamp_config_t *c, uint32_t now);
uint16_t lamp_moon(uint32_t now);                           // lit share of the disc, 0 to 10000
uint16_t lamp_heat(const lamp_config_t *c, int tenths);     // the most any channel may have
// The hottest of them; LAMP_NO_SENSOR if any is missing: the board it was on may be the hot one
int lamp_hottest(const int *tenths, int n);
// The fans' speed, 0 to 10000. `was`: the speed until now, so that they do not start and stop all the time.
uint16_t lamp_fan(const lamp_config_t *c, int tenths, uint16_t was);
// The temperature to dim by: a lamp whose fan stands still when it should not is taken to be 10 degrees warmer
int lamp_felt(int tenths, bool fan_stuck);
// All of it together. now 0: the time is not known. tenths: what lamp_felt says
void lamp_levels(const lamp_config_t *c, uint32_t now, int tenths, uint16_t level[LAMP_CHANNELS]);
uint16_t lamp_duty(const lamp_output_t *o, uint16_t level);
// Temperature from a 10 kΩ NTC to ground with a pull-up of 10 kΩ, from its share of the supply (0 to 65535)
int lamp_ntc(uint32_t share, unsigned beta);

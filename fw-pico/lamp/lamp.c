// SPDX-License-Identifier: Apache-2.0
#include "lamp.h"

#include <math.h>
#include <string.h>

#define DAY 86400u

void lamp_defaults(lamp_config_t *c) {
    memset(c, 0, sizeof *c);
    c->warm = 600;
    c->hot = 750;
    c->hot_level = 2000;
    c->fan_from = 380;
    c->fan_full = 520;
    c->sensors = 1;
    c->no_clock = 0;
}

const char *lamp_check(const lamp_config_t *c) {
    if (c->points > LAMP_POINTS) return "too many points";
    for (int i = 0; i < c->points; i++) {
        if (c->point[i].minute >= 1440) return "a point's time is past midnight";
        if (i && c->point[i].minute <= c->point[i - 1].minute) return "points out of order";
        for (int ch = 0; ch < LAMP_CHANNELS; ch++) if (c->point[i].level[ch] > LAMP_FULL) return "a level above 100 %";
    }
    if (c->ramp_from > LAMP_FULL || c->moon_level > LAMP_FULL || c->hot_level > LAMP_FULL || c->no_clock > LAMP_FULL)
        return "a share above 100 %";
    if (c->moon_channel > LAMP_CHANNELS) return "no such moon channel";
    if (c->sensors < 1 || c->sensors > LAMP_SENSORS) return "1 to 8 thermometers";
    if (c->fans > LAMP_FANS) return "at most two fans";
    if (c->fan_from < 0 || c->fan_from >= c->fan_full) return "a fan must start below its full speed";
    if (c->warm >= c->hot) return "dimming must start below the hot limit";
    if (c->utc_offset < -720 || c->utc_offset > 840) return "UTC offset";
    return NULL;
}

bool lamp_point_set(lamp_config_t *c, const lamp_point_t *p) {
    int i = 0;
    while (i < c->points && c->point[i].minute < p->minute) i++;
    if (i == c->points || c->point[i].minute != p->minute) {
        if (c->points >= LAMP_POINTS) return false;
        memmove(&c->point[i + 1], &c->point[i], (size_t)(c->points - i) * sizeof *p);
        c->points++;
    }
    c->point[i] = *p;
    return true;
}

// Straight lines between the points, and from the last one over midnight to the first
uint16_t lamp_curve(const lamp_config_t *c, int ch, uint32_t second) {
    if (!c->points) return 0;
    int next = 0;
    while (next < c->points && c->point[next].minute * 60u <= second) next++;
    const lamp_point_t *a = &c->point[(next + c->points - 1) % c->points], *b = &c->point[next % c->points];
    int32_t span = (int32_t)(b->minute * 60u) - (int32_t)(a->minute * 60u);
    int32_t gone = (int32_t)second - (int32_t)(a->minute * 60u);
    if (span <= 0) span += DAY;
    if (gone < 0) gone += DAY;
    int32_t from = a->level[ch], to = b->level[ch];
    return (uint16_t)(from + (int32_t)((int64_t)(to - from) * gone / span));
}

uint16_t lamp_ramp(const lamp_config_t *c, uint32_t now) {
    if (!c->ramp_start || !c->ramp_days) return LAMP_FULL;
    if (now <= c->ramp_start) return c->ramp_from;
    uint32_t gone = now - c->ramp_start, all = c->ramp_days * DAY;
    if (gone >= all) return LAMP_FULL;
    return (uint16_t)(c->ramp_from + (int64_t)(LAMP_FULL - c->ramp_from) * gone / all);
}

// The mean lunation, from the new moon of 6 January 2000, 18:14 UTC. The real moon runs up to about 14 hours ahead of
// it or behind.
uint16_t lamp_moon(uint32_t now) {
    double month = 29.530588853 * DAY, age = fmod((double)now - 947182440.0, month);
    if (age < 0) age += month;
    return (uint16_t)lround((1.0 - cos(2.0 * 3.14159265358979 * age / month)) / 2.0 * LAMP_FULL);
}

uint16_t lamp_heat(const lamp_config_t *c, int t) {
    if (t == LAMP_NO_SENSOR || t >= c->hot) return c->hot_level;
    if (t <= c->warm) return LAMP_FULL;
    return (uint16_t)(LAMP_FULL - (int32_t)(LAMP_FULL - c->hot_level) * (t - c->warm) / (c->hot - c->warm));
}

#define FAN_LEAST 2500                  // below a fifth many fans do as they like
#define FAN_REST  30                    // tenths cooler than where it starts, it stops
uint16_t lamp_fan(const lamp_config_t *c, int t, uint16_t was) {
    if (!c->fans) return 0;
    if (t == LAMP_NO_SENSOR || t >= c->fan_full) return LAMP_FULL;
    if (t < (was ? c->fan_from - FAN_REST : c->fan_from)) return 0;
    if (t <= c->fan_from) return FAN_LEAST;
    return (uint16_t)(FAN_LEAST + (int32_t)(LAMP_FULL - FAN_LEAST) * (t - c->fan_from) / (c->fan_full - c->fan_from));
}

int lamp_felt(int t, bool stuck) { return t == LAMP_NO_SENSOR || !stuck ? t : t + 100; }

int lamp_hottest(const int *t, int n) {
    int most = LAMP_NO_SENSOR;
    for (int i = 0; i < n; i++) {
        if (t[i] == LAMP_NO_SENSOR) return LAMP_NO_SENSOR;
        if (t[i] > most) most = t[i];
    }
    return most;
}

void lamp_levels(const lamp_config_t *c, uint32_t now, int tenths, uint16_t level[LAMP_CHANNELS]) {
    uint32_t second = (uint32_t)(((int64_t)now + c->utc_offset * 60) % DAY);
    uint32_t ramp = lamp_ramp(c, now), heat = lamp_heat(c, tenths);
    for (int ch = 0; ch < LAMP_CHANNELS; ch++) {
        uint32_t l = 0;
        if (now) {
            l = lamp_curve(c, ch, second) * ramp / LAMP_FULL;
            if (ch + 1 == c->moon_channel) {        // where the curve leaves the channel dark
                uint32_t m = (uint32_t)c->moon_level * lamp_moon(now) / LAMP_FULL;
                if (l < m) l = m;
            }
        } else {                                    // no slow start to go by either: its lowest share, if one is set
            for (int i = 0; i < c->points; i++) if (c->point[i].level[ch] > l) l = c->point[i].level[ch];
            l = l * c->no_clock / LAMP_FULL;
            if (c->ramp_start && c->ramp_days) l = l * c->ramp_from / LAMP_FULL;
        }
        level[ch] = (uint16_t)(l * heat / LAMP_FULL);     // all by the same share: the colour stays
    }
}

uint16_t lamp_duty(const lamp_output_t *o, uint16_t level) {
    if (!level) return o->off;
    if (level > LAMP_FULL) level = LAMP_FULL;
    return (uint16_t)(o->lo + ((int32_t)o->hi - (int32_t)o->lo) * (int64_t)level / LAMP_FULL);
}

int lamp_ntc(uint32_t share, unsigned beta) {
    if (share < 1300 || share > 64200) return LAMP_NO_SENSOR;       // shorted or not there
    double r = (double)share / (65536.0 - share);                   // of its resistance at 25 °C
    return (int)lround((1.0 / (1.0 / 298.15 + log(r) / beta) - 273.15) * 10.0);
}

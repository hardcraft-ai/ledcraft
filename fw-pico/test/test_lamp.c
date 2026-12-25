// SPDX-License-Identifier: Apache-2.0
#include <stdio.h>
#include <stdlib.h>

#include "lamp.h"

static int failed;
#define NEAR(what, got, want, by) do { long g = (long)(got), w = (long)(want); \
    if (labs(g - w) > (by)) { printf("FAILED %s: %ld, expected %ld\n", what, g, w); failed++; } } while (0)

int main(void) {
    lamp_config_t c;
    uint16_t l[LAMP_CHANNELS];
    lamp_defaults(&c);
    NEAR("defaults are sound", lamp_check(&c) == NULL, 1, 0);
    lamp_levels(&c, 1800000000u, 250, l);
    NEAR("dark with no curve", l[0], 0, 0);

    // Given out of order: 20:00 dark, 08:00 dark, 12:00 80 %, 16:00 80 %
    lamp_point_t p[] = { { 1200, { 0 } }, { 480, { 0 } }, { 720, { 8000, 4000 } }, { 960, { 8000, 4000 } } };
    for (int i = 0; i < 4; i++) lamp_point_set(&c, &p[i]);
    NEAR("sorted", lamp_check(&c) == NULL && c.points == 4, 1, 0);
    lamp_point_set(&c, &p[2]);
    NEAR("same minute replaces", c.points, 4, 0);
    NEAR("half way up", lamp_curve(&c, 0, 10 * 3600), 4000, 1);
    NEAR("noon", lamp_curve(&c, 1, 13 * 3600), 4000, 0);
    NEAR("before the first point", lamp_curve(&c, 0, 3600), 0, 0);
    NEAR("last second of the day", lamp_curve(&c, 0, 86399), 0, 0);
    lamp_point_t night = { 1380, { 1000 } }, morning = { 60, { 0 } };
    lamp_config_t n;
    lamp_defaults(&n);
    lamp_point_set(&n, &night); lamp_point_set(&n, &morning);
    NEAR("over midnight, before", lamp_curve(&n, 0, 23 * 3600 + 1800), 750, 1);
    NEAR("over midnight, at", lamp_curve(&n, 0, 0), 500, 1);
    int last = lamp_curve(&c, 0, 0);
    for (unsigned s = 1; s < 86400; s++) { int v = lamp_curve(&c, 0, s); if (abs(v - last) > 1) { NEAR("no jumps", v, last, 1); break; } last = v; }

    uint32_t day0 = 1799971200u;            // a midnight UTC
    c.ramp_start = day0; c.ramp_days = 40; c.ramp_from = 3000;
    NEAR("slow start, first day", lamp_ramp(&c, day0), 3000, 0);
    NEAR("slow start, half way", lamp_ramp(&c, day0 + 20 * 86400), 6500, 1);
    NEAR("slow start, over", lamp_ramp(&c, day0 + 41 * 86400), LAMP_FULL, 0);
    lamp_levels(&c, day0 + 20 * 86400 + 13 * 3600, 250, l);
    NEAR("curve times slow start", l[0], 5275, 2);     // 20 days and 13 hours
    c.utc_offset = 120;
    lamp_levels(&c, day0 + 60 * 86400 + 8 * 3600, 250, l);
    NEAR("08:00 UTC is 10:00 at +2 h", l[0], 4000, 1);

    NEAR("new moon 2000-01-06", lamp_moon(947182440u), 0, 1);
    NEAR("full moon 2000-01-21", lamp_moon(948429600u), LAMP_FULL, 150);
    NEAR("new moon 2024-04-08 (eclipse)", lamp_moon(1712600460u), 0, 60);
    NEAR("full moon 2025-03-14 (eclipse)", lamp_moon(1741935300u), LAMP_FULL, 60);
    c.moon_channel = 2; c.moon_level = 100;
    lamp_levels(&c, 1741935300u - 5 * 3600, 250, l);     // 01:55 UTC, before the slow start: dark but for the moon
    NEAR("moonlight at night", l[1], 100, 2);
    NEAR("others dark", l[0], 0, 0);

    NEAR("cool", lamp_heat(&c, 400), LAMP_FULL, 0);
    NEAR("warm, half way", lamp_heat(&c, 675), 6000, 1);
    NEAR("hot", lamp_heat(&c, 900), 2000, 0);
    NEAR("sensor broken", lamp_heat(&c, LAMP_NO_SENSOR), 2000, 0);
    int three[] = { 312, 455, 298 }, gap[] = { 312, LAMP_NO_SENSOR, 298 }, cold[] = { -50 };
    NEAR("the hottest of three", lamp_hottest(three, 3), 455, 0);
    NEAR("one of three missing", lamp_hottest(gap, 3), LAMP_NO_SENSOR, 0);
    NEAR("one alone, below zero", lamp_hottest(cold, 1), -50, 0);
    c.sensors = 9; NEAR("nine thermometers", lamp_check(&c) != NULL, 1, 0);
    c.sensors = 0; NEAR("no thermometer", lamp_check(&c) != NULL, 1, 0);
    c.sensors = 1;
    lamp_levels(&c, 0, 250, l);
    NEAR("no clock: dark by default", l[0], 0, 0);
    c.no_clock = 5000; c.ramp_start = 0;
    lamp_levels(&c, 0, 250, l);
    NEAR("no clock: half", l[0], 4000, 0);

    lamp_output_t analog = { 100000, 0, 8000, 50000 }, inverted = { 1000, 65535, 65535, 0 };
    NEAR("off", lamp_duty(&analog, 0), 0, 0);
    NEAR("lowest", lamp_duty(&analog, 1), 8004, 1);
    NEAR("full", lamp_duty(&analog, LAMP_FULL), 50000, 0);
    NEAR("inverted half", lamp_duty(&inverted, 5000), 32767, 1);
    NEAR("inverted off", lamp_duty(&inverted, 0), 65535, 0);

    NEAR("NTC 25 °C", lamp_ntc(32768, 3950), 250, 1);
    NEAR("NTC 60 °C", lamp_ntc((uint32_t)(65536 * 0.2485 / 1.2485), 3950), 600, 3);   // exp(3950 (1/333.15 - 1/298.15))
    NEAR("NTC open", lamp_ntc(65535, 3950), LAMP_NO_SENSOR, 0);
    NEAR("NTC shorted", lamp_ntc(0, 3950), LAMP_NO_SENSOR, 0);

    lamp_config_t f;
    lamp_defaults(&f);
    NEAR("no fan", lamp_fan(&f, 900, 0), 0, 0);
    f.fans = 1;
    NEAR("cool, the fan rests", lamp_fan(&f, 379, 0), 0, 0);
    NEAR("it starts", lamp_fan(&f, 380, 0), 2500, 0);
    NEAR("runs on a little cooler", lamp_fan(&f, 355, 2500), 2500, 0);
    NEAR("and stops", lamp_fan(&f, 349, 2500), 0, 0);
    NEAR("half way", lamp_fan(&f, 450, 2500), 6250, 1);
    NEAR("full", lamp_fan(&f, 520, 0), LAMP_FULL, 0);
    NEAR("no thermometer, full", lamp_fan(&f, LAMP_NO_SENSOR, 0), LAMP_FULL, 0);
    NEAR("a stuck fan dims earlier", lamp_heat(&f, lamp_felt(575, true)), lamp_heat(&f, 675), 0);
    NEAR("a turning one does not", lamp_heat(&f, lamp_felt(575, false)), LAMP_FULL, 0);
    NEAR("no thermometer stays so", lamp_felt(LAMP_NO_SENSOR, true), LAMP_NO_SENSOR, 0);
    f.fan_from = 600;
    NEAR("start above full is refused", lamp_check(&f) != NULL, 1, 0);
    puts(failed ? "FAILED" : "ok");
    return failed != 0;
}

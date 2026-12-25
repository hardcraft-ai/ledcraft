// SPDX-License-Identifier: Apache-2.0
// LedCraft on a Raspberry Pi Pico: an aquarium lamp of up to eight channels behind the Hardcraft line protocol (USB
// serial, and on a board with a radio a TCP socket and Bluetooth LE; craftcore brings those). GP2 to GP9 dim the LED
// drivers of channels 1 to 8, GP26 reads the temperature of the LED board (10 kΩ NTC to ground, 10 kΩ to 3.3 V). With
// several LED boards GP10 to GP12 choose whose thermometer an analog switch (74HC4051) joins to GP26. GP28 slows the fans
// (a transistor turns the signal over: a dead controller leaves them at full speed), GP27 and GP1 count their turns.
//
//   ++lamp                        everything now, one line of JSON
//   ++ch N [HZ OFF LO HI]         channel N's dimming signal: frequency, then duty in % when off, at the least and at
//                                 the most light; HZ 0 takes the channel away
//   ++at [HH:MM L1 L2 ...]        a point of the day's curve, levels in % of full current; alone: all points
//   ++at HH:MM -                  takes that point away; ++at - all of them
//   ++ramp [DAYS FROM]            a slow start from now: FROM % of the curve to all of it in DAYS; 0 ends it
//   ++moon [N LEVEL]              moonlight on channel N, LEVEL % at full moon; 0 none
//   ++heat [WARM HOT LEVEL]       °C where dimming starts, °C where it ends, % left then and with a broken sensor
//   ++temps [N]                   how many thermometers there are, 1 to 8; the hottest counts
//   ++fan [N FROM FULL]           how many fans, 0 to 2; °C at the LEDs where they start and where they run full
//   ++noclock [LEVEL]             % of the curve's highest levels while the time is not known (default 0, dark)
//   ++time [UNIX]                 the clock, UTC; ++utc [MINUTES] the lamp's day against it
//   ++set L1 L2 ... [for SECONDS] these levels for a while (an hour, a day at most), then the curve; ++auto at once
//   ++save, ++defaults            the settings to flash; back to none (until ++save, in memory only)
//
// Over the network, which anybody on it can use, only ++lamp, ++auto, the settings without arguments, and ++set up to
// the brightest the curve and the slow start allow today.
#include <stdarg.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include "craft.h"
#include "hal.h"
#include "hardware/flash.h"
#include "hardware/gpio.h"
#include "lamp.h"
#include "layout.h"
#include "pico/flash.h"
#include "pico/stdlib.h"
#if CRAFT_RADIO
#include "lwip/apps/sntp.h"
#include "lwip/netif.h"
#endif

#define FIRST_PIN 2
#define NTC_PIN   26
#define NTC_BETA  3950
#define SELECT    10            // GP10 to GP12
#define FAN_PIN   28
#define FAN_HZ    25000         // what 4-pin fans are made for
#define FAN_WAIT  100           // ticks a fan gets to start turning
#define TICK_MS   50
#define SLEW      250           // hundredths of a per cent a tick: dark to full in two seconds

static lamp_config_t config;
static uint16_t shown[LAMP_CHANNELS], manual[LAMP_CHANNELS];
static uint32_t manual_left;    // ticks
static int tenths = LAMP_NO_SENSOR, each[LAMP_SENSORS];     // the hottest; every one
static int turn;                // which one the switch is at
static bool dirty;
static const uint8_t tach[LAMP_FANS] = { 27, 1 };
static volatile uint32_t pulses[LAMP_FANS];     // two a turn
static uint16_t blowing;        // the fans' speed asked for
static uint32_t rpm[LAMP_FANS], asked;          // turns a minute; ticks since they were asked to run
static bool stuck;              // asked to run, and one of them does not

// ---- the clock: from SNTP or ++time, kept by the crystal, gone with the power

static uint32_t clock_base;     // unix time when the chip's microseconds were zero; 0: not known

void clock_set_unix(uint32_t s) {
    if (s > 1735689600u) clock_base = s - (uint32_t)(time_us_64() / 1000000);       // not before 2025
}
static uint32_t now(void) { return clock_base ? clock_base + (uint32_t)(time_us_64() / 1000000) : 0; }

static void clock_poll(void) {
#if CRAFT_RADIO
    static bool started;
    if (started || !netif_default || ip4_addr_isany(netif_ip4_addr(netif_default))) return;
    sntp_setoperatingmode(SNTP_OPMODE_POLL);
    sntp_setservername(0, "pool.ntp.org");
    sntp_init();
    started = true;
#endif
}

// ---- settings: one sector that a firmware update leaves alone (craftcore's layout.h)

#define MAGIC 0x3344454cu       // "LED3": another number when lamp_config_t changes
typedef struct { uint32_t magic, size, sum; lamp_config_t config; } stored_t;
_Static_assert(sizeof(stored_t) <= FLASH_SECTOR_SIZE, "settings outgrow their sector");

static uint32_t checksum(const lamp_config_t *c) {      // FNV-1a
    uint32_t h = 2166136261u;
    for (size_t i = 0; i < sizeof *c; i++) h = (h ^ ((const uint8_t *)c)[i]) * 16777619u;
    return h;
}
static union { stored_t s; uint8_t page[(sizeof(stored_t) + FLASH_PAGE_SIZE - 1) / FLASH_PAGE_SIZE * FLASH_PAGE_SIZE]; } job;
static void write_job(void *arg) {
    (void)arg;
    flash_range_erase(SETTINGS, FLASH_SECTOR_SIZE);
    flash_range_program(SETTINGS, job.page, sizeof job.page);
}
static bool save(void) {
    memset(&job, 0xff, sizeof job);
    job.s = (stored_t){ MAGIC, sizeof config, checksum(&config), config };
    return flash_safe_execute(write_job, NULL, 1000) == PICO_OK && !memcmp((const void *)(XIP_BASE + SETTINGS), &job, sizeof(stored_t));
}
static void load(void) {
    const stored_t *s = (const void *)(XIP_BASE + SETTINGS);
    lamp_defaults(&config);
    if (s->magic == MAGIC && s->size == sizeof config && s->sum == checksum(&s->config) && !lamp_check(&s->config)) config = s->config;
}

// ---- the lamp

static bool output(int ch, uint16_t level) {
    const lamp_output_t *o = &config.out[ch];
    return !o->hz || craft_pwm(FIRST_PIN + ch, o->hz, lamp_duty(o, level));
}

static void look_at(int sensor) {
    turn = sensor;
    if (config.sensors > 1) gpio_put_masked(7u << SELECT, (uint32_t)sensor << SELECT);
}
static void sensors_start(void) {       // none read yet: held to the hot level until each has been
    for (int i = 0; i < LAMP_SENSORS; i++) each[i] = LAMP_NO_SENSOR;
    tenths = LAMP_NO_SENSOR;
    if (config.sensors > 1) for (int i = 0; i < 3; i++) {
        craft_pin_take(SELECT + i);
        gpio_init((uint)(SELECT + i));
        gpio_set_dir((uint)(SELECT + i), GPIO_OUT);
    }
    look_at(0);
}
static void measure(void) {             // one a tick: the filter at GP26 has the time between to settle
    int mv = craft_adc(NTC_PIN);
    each[turn] = mv < 0 ? LAMP_NO_SENSOR : lamp_ntc((uint32_t)mv * 65536u / 3300u, NTC_BETA);
    tenths = lamp_hottest(each, config.sensors);
    look_at((turn + 1) % config.sensors);
}

static void turned(uint pin, uint32_t events) {
    (void)events;
    for (int i = 0; i < LAMP_FANS; i++) if (pin == tach[i]) pulses[i]++;
}
static void fans_start(void) {
    static bool taken[LAMP_FANS], driven;
    for (int i = 0; i < config.fans; i++) if (!taken[i]) {
        craft_pin_take(tach[i]);
        gpio_init(tach[i]);
        gpio_pull_up(tach[i]);
        gpio_set_irq_enabled_with_callback(tach[i], GPIO_IRQ_EDGE_FALL, true, turned);
        taken[i] = true;
    }
    if (config.fans && !driven) { craft_pin_take(FAN_PIN); driven = true; }
    asked = 0; stuck = false;
    if (!config.fans) blowing = 0;
}
static void fans(void) {                // every tick; the turns are counted over a second
    static uint32_t ticks, seen[LAMP_FANS];
    if (!config.fans) return;
    blowing = lamp_fan(&config, tenths, blowing);
    craft_pwm(FAN_PIN, FAN_HZ, (uint16_t)(65535u - blowing * 65535u / LAMP_FULL));
    asked = blowing ? asked + 1 : 0;
    if (++ticks % (1000 / TICK_MS)) return;
    bool still = false;
    for (int i = 0; i < config.fans; i++) {
        uint32_t n = pulses[i];
        rpm[i] = (n - seen[i]) * 30;
        seen[i] = n;
        still |= !rpm[i];
    }
    stuck = asked > FAN_WAIT && still;
}

static void tick(void) {
    uint16_t want[LAMP_CHANNELS];
    measure();
    fans();
    int felt = lamp_felt(tenths, stuck);
    if (manual_left) {
        uint32_t heat = lamp_heat(&config, felt);
        manual_left--;
        for (int ch = 0; ch < LAMP_CHANNELS; ch++) want[ch] = (uint16_t)(manual[ch] * heat / LAMP_FULL);
    } else {
        lamp_levels(&config, now(), felt, want);
    }
    for (int ch = 0; ch < LAMP_CHANNELS; ch++) {
        int step = want[ch] - shown[ch];
        if (step > SLEW) step = SLEW;
        if (step < -SLEW) step = -SLEW;
        shown[ch] = (uint16_t)(shown[ch] + step);
        output(ch, shown[ch]);
    }
}

// ---- commands

static void replyf(const char *fmt, ...) __attribute__((format(printf, 1, 2)));
static void replyf(const char *fmt, ...) {
    char b[400];
    va_list ap;
    va_start(ap, fmt);
    vsnprintf(b, sizeof b, fmt, ap);
    va_end(ap);
    craft_reply(b);
}

// Up to max numbers of 0 to `most`; what follows them is left in *rest. -1: something out of range.
static int numbers(const char *a, double *v, int max, double most, const char **rest) {
    int n = 0;
    while (a && *a && n < max) {
        char *end;
        double d = strtod(a, &end);
        if (end == a) break;
        if (!(d >= 0 && d <= most)) return -1;
        v[n++] = d;
        a = end;
        while (*a == ' ') a++;
    }
    if (rest) *rest = a ? a : "";
    return n;
}
static uint16_t share(double percent) { return (uint16_t)(percent * LAMP_FULL / 100 + 0.5); }
static uint16_t duty(double percent) { return (uint16_t)(percent * 65535 / 100 + 0.5); }

// A changed setting is taken only if the whole is sound
static void take(const lamp_config_t *c) {
    const char *wrong = lamp_check(c);
    if (wrong) { replyf("error: %s\n", wrong); return; }
    config = *c;
    dirty = true;
    craft_reply("ok, in memory: ++save keeps it\n");
}

static void show_points(void) {
    for (int i = 0; i < config.points; i++) {
        const lamp_point_t *p = &config.point[i];
        char b[120];
        int n = snprintf(b, sizeof b, "%02u:%02u", p->minute / 60u, p->minute % 60u);
        for (int ch = 0; ch < LAMP_CHANNELS; ch++) n += snprintf(b + n, sizeof b - (size_t)n, " %.2f", p->level[ch] / 100.0);
        replyf("%s\n", b);
    }
    replyf("ok %u\n", config.points);
}

static void at(const char *a) {
    lamp_config_t c = config;
    unsigned h, m;
    int used = 0;
    if (!strcmp(a, "-")) { c.points = 0; take(&c); return; }
    if (sscanf(a, "%2u:%2u%n", &h, &m, &used) != 2 || !used || h > 23 || m > 59) { craft_reply("error: ++at HH:MM L1 L2 ...\n"); return; }
    a += used;
    while (*a == ' ') a++;
    lamp_point_t p = { .minute = (uint16_t)(h * 60 + m) };
    if (!strcmp(a, "-")) {
        for (int i = 0; i < c.points; i++) if (c.point[i].minute == p.minute) {
            memmove(&c.point[i], &c.point[i + 1], (size_t)(c.points - i - 1) * sizeof p);
            c.points--;
            take(&c);
            return;
        }
        craft_reply("error: no point at that time\n");
        return;
    }
    double v[LAMP_CHANNELS];
    const char *rest;
    int n = numbers(a, v, LAMP_CHANNELS, 100, &rest);
    if (n < 1 || *rest) { craft_reply("error: levels are 0 to 100, one for each channel\n"); return; }
    for (int i = 0; i < n; i++) p.level[i] = share(v[i]);
    if (!lamp_point_set(&c, &p)) { replyf("error: %u points at most\n", LAMP_POINTS); return; }
    take(&c);
}

static void channel(const char *a) {
    double v[5];
    const char *rest = "";
    int n = numbers(a, v, 5, 1000000, &rest);
    if (n < 1 || *rest || v[0] < 1 || v[0] > LAMP_CHANNELS) { craft_reply("error: ++ch N [HZ OFF LO HI], N 1 to 8\n"); return; }
    int ch = (int)v[0] - 1;
    if (n == 1) {
        const lamp_output_t *o = &config.out[ch];
        replyf("GP%d %lu Hz, off %.2f %%, from %.2f %% to %.2f %%\n", FIRST_PIN + ch, (unsigned long)o->hz, o->off / 655.35, o->lo / 655.35, o->hi / 655.35);
        return;
    }
    if (!craft_trusted()) { craft_reply("error: over USB or Bluetooth only\n"); return; }
    if (v[1] == 0) {
        craft_pwm(FIRST_PIN + ch, 0, 0);
        config.out[ch] = (lamp_output_t){ 0 };
    } else {
        if (n != 5 || v[1] < 100 || v[1] > 200000 || v[2] > 100 || v[3] > 100 || v[4] > 100) { craft_reply("error: HZ 100 to 200000, then three duties in %\n"); return; }
        config.out[ch] = (lamp_output_t){ (uint32_t)v[1], duty(v[2]), duty(v[3]), duty(v[4]) };
        // Two channels share a timer and so a frequency (1 and 2, 3 and 4 ...)
        lamp_output_t *pair = &config.out[ch ^ 1];
        if (pair->hz && pair->hz != config.out[ch].hz) {
            pair->hz = config.out[ch].hz;
            replyf("channel %d is on the same timer: its frequency changed too\n", (ch ^ 1) + 1);
        }
    }
    dirty = true;
    craft_reply("ok, in memory: ++save keeps it\n");
}

static void set(const char *a) {
    double v[LAMP_CHANNELS], seconds = 3600;
    const char *rest;
    int n = numbers(a, v, LAMP_CHANNELS, 100, &rest);
    if (n < 1 || (*rest && sscanf(rest, "for %lf", &seconds) != 1) || !(seconds >= 1 && seconds <= 86400)) {
        craft_reply("error: ++set L1 L2 ... [for SECONDS], 0 to 100 %, a day at most\n");
        return;
    }
    bool held = false;
    memset(manual, 0, sizeof manual);
    for (int ch = 0; ch < n; ch++) {
        manual[ch] = share(v[ch]);
        if (craft_trusted()) continue;
        uint32_t most = 0;
        for (int i = 0; i < config.points; i++) if (config.point[i].level[ch] > most) most = config.point[i].level[ch];
        most = most * (now() ? lamp_ramp(&config, now()) : config.ramp_start ? config.ramp_from : LAMP_FULL) / LAMP_FULL;
        if (manual[ch] > most) { manual[ch] = (uint16_t)most; held = true; }
    }
    manual_left = (uint32_t)(seconds * 1000 / TICK_MS);
    replyf("ok for %.0f s%s\n", seconds, held ? ", held to the brightest of the day's curve" : "");
}

static void status(void) {
    char b[480];
    int n = snprintf(b, sizeof b, "{\"time\":%lu,\"mode\":\"%s\",\"left_s\":%lu,\"levels\":[", (unsigned long)now(),
                     manual_left ? "set" : now() ? "curve" : "no clock", (unsigned long)(manual_left * TICK_MS / 1000));
    for (int ch = 0; ch < LAMP_CHANNELS; ch++) n += snprintf(b + n, sizeof b - (size_t)n, "%s%.2f", ch ? "," : "", config.out[ch].hz ? shown[ch] / 100.0 : 0.0);
    n += snprintf(b + n, sizeof b - (size_t)n, "],\"temp_c\":");
    n += tenths == LAMP_NO_SENSOR ? snprintf(b + n, sizeof b - (size_t)n, "null") : snprintf(b + n, sizeof b - (size_t)n, "%.1f", tenths / 10.0);
    for (int i = 0; config.sensors > 1 && i < config.sensors; i++) {
        n += snprintf(b + n, sizeof b - (size_t)n, i ? "," : ",\"temps_c\":[");
        n += each[i] == LAMP_NO_SENSOR ? snprintf(b + n, sizeof b - (size_t)n, "null") : snprintf(b + n, sizeof b - (size_t)n, "%.1f", each[i] / 10.0);
        if (i == config.sensors - 1) n += snprintf(b + n, sizeof b - (size_t)n, "]");
    }
    if (config.fans) n += snprintf(b + n, sizeof b - (size_t)n, ",\"fan\":{\"speed\":%.0f,\"rpm\":[%lu", blowing / 100.0, (unsigned long)rpm[0]);
    if (config.fans > 1) n += snprintf(b + n, sizeof b - (size_t)n, ",%lu", (unsigned long)rpm[1]);
    if (config.fans) n += snprintf(b + n, sizeof b - (size_t)n, "],\"stuck\":%s}", stuck ? "true" : "false");
    snprintf(b + n, sizeof b - (size_t)n, ",\"heat_limit\":%.2f,\"ramp\":%.2f,\"moon\":%.2f,\"saved\":%s}\n", lamp_heat(&config, lamp_felt(tenths, stuck)) / 100.0,
             (now() ? lamp_ramp(&config, now()) : config.ramp_start ? config.ramp_from : LAMP_FULL) / 100.0, now() ? lamp_moon(now()) / 100.0 : 0.0, dirty ? "false" : "true");
    craft_reply(b);
}

static bool command(const char *line) {
    const char *a, *rest = "";
    double v[3];
    lamp_config_t c = config;
    if (craft_is_cmd(line, "lamp", &a)) { status(); return true; }
    if (craft_is_cmd(line, "auto", &a)) { manual_left = 0; craft_reply("ok\n"); return true; }
    if (craft_is_cmd(line, "ch", &a)) { channel(a); return true; }
    if (craft_is_cmd(line, "set", &a)) { set(a); return true; }

    bool ours = false;
    static const char *const names[] = { "at", "ramp", "moon", "heat", "temps", "fan", "noclock", "time", "utc", "save", "defaults" };
    for (size_t i = 0; i < sizeof names / sizeof *names; i++) ours |= craft_is_cmd(line, names[i], &a);
    if (!ours) return false;
    bool changes = a || craft_is_cmd(line, "save", &rest) || craft_is_cmd(line, "defaults", &rest);
    if (changes && !craft_trusted()) { craft_reply("error: over USB or Bluetooth only\n"); return true; }

    if (craft_is_cmd(line, "at", &a)) {
        if (a) at(a); else show_points();
    } else if (craft_is_cmd(line, "ramp", &a)) {
        if (!a) { replyf("%u days from %.2f %%, now %.2f %%\n", c.ramp_start ? c.ramp_days : 0u, c.ramp_from / 100.0, (now() ? lamp_ramp(&c, now()) : LAMP_FULL) / 100.0); return true; }
        int n = numbers(a, v, 2, 365, &rest);
        if (n == 1 && v[0] == 0) c.ramp_start = c.ramp_days = c.ramp_from = 0;
        else if (n != 2 || *rest || v[0] < 1 || v[1] > 100) { craft_reply("error: ++ramp DAYS FROM, or 0\n"); return true; }
        else if (!now()) { craft_reply("error: the time is not known yet: ++time UNIX\n"); return true; }
        else { c.ramp_start = now(); c.ramp_days = (uint16_t)v[0]; c.ramp_from = share(v[1]); }
        take(&c);
    } else if (craft_is_cmd(line, "moon", &a)) {
        if (!a) { replyf("channel %u, %.2f %% at full moon\n", c.moon_channel, c.moon_level / 100.0); return true; }
        int n = numbers(a, v, 2, 100, &rest);
        if (n == 1 && v[0] == 0) c.moon_channel = 0, c.moon_level = 0;
        else if (n != 2 || *rest) { craft_reply("error: ++moon N LEVEL, or 0\n"); return true; }
        else c.moon_channel = (uint8_t)v[0], c.moon_level = share(v[1]);
        take(&c);
    } else if (craft_is_cmd(line, "heat", &a)) {
        if (!a) { replyf("dims from %.1f C to %.1f C, %.2f %% left\n", c.warm / 10.0, c.hot / 10.0, c.hot_level / 100.0); return true; }
        if (numbers(a, v, 3, 100, &rest) != 3 || *rest) { craft_reply("error: ++heat WARM HOT LEVEL\n"); return true; }
        c.warm = (int16_t)(v[0] * 10); c.hot = (int16_t)(v[1] * 10); c.hot_level = share(v[2]);
        take(&c);
    } else if (craft_is_cmd(line, "temps", &a)) {
        if (!a) { craft_reply_int(c.sensors); return true; }
        if (numbers(a, v, 1, LAMP_SENSORS, &rest) != 1 || *rest || v[0] < 1) { craft_reply("error: ++temps N, 1 to 8\n"); return true; }
        c.sensors = (uint8_t)v[0];
        take(&c);
        sensors_start();
    } else if (craft_is_cmd(line, "fan", &a)) {
        if (!a) { replyf("%u, from %.1f C, full at %.1f C\n", c.fans, c.fan_from / 10.0, c.fan_full / 10.0); return true; }
        int n = numbers(a, v, 3, 100, &rest);
        if ((n != 1 && n != 3) || *rest || v[0] > LAMP_FANS) { craft_reply("error: ++fan N [FROM FULL], N 0 to 2\n"); return true; }
        c.fans = (uint8_t)v[0];
        if (n == 3) c.fan_from = (int16_t)(v[1] * 10), c.fan_full = (int16_t)(v[2] * 10);
        take(&c);
        if (!config.fans && blowing) craft_pwm(FAN_PIN, FAN_HZ, 65535u);
        fans_start();
    } else if (craft_is_cmd(line, "noclock", &a)) {
        if (!a) { replyf("%.2f %%\n", c.no_clock / 100.0); return true; }
        if (numbers(a, v, 1, 100, &rest) != 1 || *rest) { craft_reply("error: ++noclock LEVEL\n"); return true; }
        c.no_clock = share(v[0]);
        take(&c);
    } else if (craft_is_cmd(line, "time", &a)) {
        if (a) clock_set_unix((uint32_t)strtoul(a, NULL, 10));
        replyf("%lu\n", (unsigned long)now());
    } else if (craft_is_cmd(line, "utc", &a)) {
        if (!a) { craft_reply_int(c.utc_offset); return true; }
        int minutes = atoi(a);
        if (minutes < -720 || minutes > 840) { craft_reply("error: -720 to 840 minutes\n"); return true; }
        c.utc_offset = (int16_t)minutes;
        take(&c);
    } else if (craft_is_cmd(line, "save", &a)) {
        bool ok = save();
        if (ok) dirty = false;
        craft_reply(ok ? "ok\n" : "error: the flash did not take it\n");
    } else {
        for (int ch = 0; ch < LAMP_CHANNELS; ch++) craft_pwm(FIRST_PIN + ch, 0, 0);
        lamp_defaults(&c);
        manual_left = 0;
        take(&c);
        sensors_start();
        fans_start();
    }
    return true;
}

static void line(const char *data, size_t len) {
    (void)data; (void)len;
    craft_reply("error: commands start with ++, see ++help\n");
}

int main(void) {
    static const craft_device_t device = {
        .name = "ledcraft", .title = "LedCraft", .what = "LedCraft aquarium lamp",
        .command = command, .line = line,
        .help = "++lamp  ++ch n [hz off lo hi]  ++at [hh:mm l1 l2 ...|-]  ++ramp [days from]  ++moon [n level]\n"
                "++heat [warm hot level]  ++temps [n]  ++noclock [level]  ++fan [n from full]  ++time [unix]  ++utc [minutes]\n"
                "++set l1 l2 ... [for seconds]  ++auto  ++save  ++defaults\n",
    };
    load();
    for (int ch = 0; ch < LAMP_CHANNELS; ch++) {        // dark before the radio starts, which takes seconds
        craft_pin_take(FIRST_PIN + ch);
        output(ch, 0);
    }
    craft_pin_take(NTC_PIN);
    sensors_start();
    craft_init(&device);
    fans_start();
    uint32_t last = craft_ms();
    for (;;) {
        craft_poll();
        clock_poll();
        if (craft_ms() - last >= TICK_MS) { last += TICK_MS; tick(); }
    }
}

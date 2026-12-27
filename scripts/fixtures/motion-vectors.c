// SPDX-License-Identifier: MIT
#include <stdint.h>
#include <stdio.h>
#include "motion.h"

static uint32_t arena[RIME_ARENA_WORDS];
static void sample(float f) { fwrite(&f, sizeof f, 1, stdout); }

int main(void) {
    for (int kind = 0; kind < 3; kind++)
        for (int i = 0; i < 48000; i++) sample(rime_fx(arena, kind, 91827, i, 48000));
    for (int i = 0; i < 9600; i++) {
        float q = (float)i / 9599.0f;
        sample(rime_race(arena, q * 96, 6, 10.376f, 80));
        sample(rime_key(arena, -15, 50, q, 2));
        sample(rime_stagger(arena, q * 240, 19, 3, 7));
        sample(rime_path(arena, -100, 150, 80, 2, q));
        sample(rime_mask(arena, q, .2f, .5f));
        sample(rime_bar_top(arena, i % 5, 5, 721));
        if (!rime_bar(arena, i % 5, 5, i % 2 ? 720 : 1280, i % 2 ? 1280 : 720, q * 96,
                      6, 10.376f, 80, i % 3 == 0)) return 1;
        fwrite(arena + RIME_OFFSET_bars + i % 5 * 10, sizeof *arena, 10, stdout);
    }
    return ferror(stdout) ? 2 : 0;
}

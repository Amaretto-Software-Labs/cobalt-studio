// SPDX-License-Identifier: MIT
#include <stdint.h>
#include <stdio.h>
#include <string.h>
#include "meter.h"

static uint32_t arena[RIME_ARENA_WORDS];

int main(void) {
    if (!rime_reset(arena)) return 1;
    for (int group = 0; group < 100; group++) {
        unsigned count = group % 3 == 0 ? 4800 : (group * 37 + 1);
        for (unsigned i = 0; i < count; i++) {
            float value = ((int)((i * 919 + group * 7) % 65536) - 32768) / 32768.0f;
            memcpy(arena + RIME_OFFSET_pcm + 31 + i, &value, sizeof(value));
        }
        float energy = rime_analyze(arena, count);
        fwrite(&energy, sizeof energy, 1, stdout);
        fwrite(arena + RIME_OFFSET_meter, sizeof *arena, 5, stdout);
        fwrite(arena + RIME_OFFSET_pcm, sizeof *arena, 31, stdout);
    }
    return ferror(stdout) ? 2 : 0;
}

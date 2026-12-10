// SPDX-License-Identifier: MIT
import { z } from 'zod';
import { projectionPoseKeys } from '../studio/projection-surfaces.mjs';

export function registerProjectionTools(server, request, asText) {
  const id = z.string().min(1).max(120);
  const frame = z.number().int().nonnegative();
  const pose = Object.fromEntries(projectionPoseKeys.map((key) => [key, z.number().optional()]));
  const crop = z.strictObject({ x: z.number(), y: z.number(), width: z.number(), height: z.number() });
  const video = z.strictObject({
    asset: z.string().regex(/^[a-f0-9]{64}\.mp4$/),
    name: id,
    frames: frame,
    inFrame: frame,
    outFrame: frame,
    fadeIn: frame,
    fadeOut: frame,
  });
  const surface = z.strictObject({
    id,
    name: id,
    startFrame: frame,
    durationFrames: z.number().int().positive(),
    source: z.strictObject({
      type: z.enum(['capture', 'crop', 'video', 'element']),
      target: id.optional(),
      clipId: id.optional(),
      video: video.optional(),
      crop: crop.optional(),
    }),
    ...pose,
    surface: z.enum(['flat', 'curved', 'wall-floor']).optional(),
    castShadow: z.boolean().optional(),
    receiveShadow: z.boolean().optional(),
    desktopFrame: z.boolean().optional(),
    replaceOriginal: z.boolean().optional(),
    breakout: z.boolean().optional(),
    parentSurfaceId: id.optional(),
    followCamera: z.boolean().optional(),
    cornerPin: z
      .array(z.tuple([z.number(), z.number()]))
      .length(4)
      .optional(),
    keyframes: z
      .array(z.strictObject({ frame, ...pose }))
      .max(120)
      .optional(),
  });
  server.registerTool(
    'inspect_surfaces',
    {
      description:
        'List projection surfaces, imported clip IDs and timings in an open presentation. Use inspect_clip for named replay elements. Returns the revision needed to edit.',
      inputSchema: { cut: id },
      annotations: { readOnlyHint: true },
    },
    async (args) => asText(await request('inspect-surfaces', args))
  );
  server.registerTool(
    'edit_surfaces',
    {
      description:
        'Create or replace named projection surfaces, remove them by stable ID, or set the shared light. Positions use normalized canvas units, Z points toward camera, angles are degrees, timing is in 24 fps presentation frames. Each upsert is one complete surface. Preserve unrelated fields from inspection.',
      inputSchema: {
        cut: id,
        expectedRevision: z.string().regex(/^[a-f0-9]{64}$/),
        upsert: z.array(surface).max(32).optional(),
        remove: z.array(id).max(32).optional(),
        camera: z
          .strictObject({
            depthOfField: z.number().min(0).max(1).optional(),
            focusKeys: z.array(z.strictObject({ frame, surfaceId: id })).max(120),
          })
          .nullable()
          .optional(),
        light: z
          .strictObject({ x: z.number(), y: z.number(), z: z.number(), intensity: z.number() })
          .nullable()
          .optional(),
      },
      annotations: { idempotentHint: true, destructiveHint: false },
    },
    async (args) => asText(await request('edit-surfaces', args))
  );
}

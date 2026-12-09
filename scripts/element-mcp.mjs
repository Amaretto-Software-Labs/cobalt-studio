// SPDX-License-Identifier: MIT
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { ELEMENT_ANIMATION_PRESETS } from '../studio/element-animations.mjs';

const origin = new URL(process.argv[2] ?? 'http://127.0.0.1:4195');
if (origin.protocol !== 'http:' || !['127.0.0.1', 'localhost', '[::1]'].includes(origin.hostname) ||
    origin.href !== origin.origin + '/') throw new Error('Pass the loopback HTTP origin of your open Studio project.');

async function request(action, body) {
  const response = await fetch(new URL('/api/elements/' + action, origin), {
    method: 'POST', redirect: 'error', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error ?? 'Studio could not complete the request.');
  return result;
}

const id = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/);
const revision = z.string().regex(/^[a-f0-9]{64}$/);
const animation = z.object({
  id, target: id, preset: z.enum(ELEMENT_ANIMATION_PRESETS),
  startFrame: z.number().int().nonnegative(), durationFrames: z.number().int().positive(),
});
const edits = z.array(z.object({ cut: id, clip: id, upsert: z.array(animation).max(100).optional(),
  remove: z.array(id).max(100).optional() })).min(1).max(100);
const server = new McpServer({ name: 'cobalt-studio-elements', version: '1.0.0' });
const asText = value => ({ content: [{ type: 'text', text: JSON.stringify(value) }] });
server.registerTool('inspect_clip', {
  description: 'Find animatable digital-double elements in the open Studio project. Filter by label or stable ID, optionally within one presentation and clip. Returns clip-local frames and the revision needed to edit.',
  inputSchema: { cut: id.optional(), clip: id.optional(), query: z.string().max(120).optional() },
  annotations: { readOnlyHint: true },
}, async args => asText(await request('inspect', args)));

server.registerTool('apply_edits', {
  description: 'Apply an atomic batch of element animations to the open Studio project. Use stable IDs to retry the same edit. Each affected presentation gets one Undo entry in the open editor.',
  inputSchema: { expectedRevision: revision, edits },
  annotations: { idempotentHint: true, destructiveHint: false },
}, async args => asText(await request('apply', args)));

server.registerTool('preview_frames', {
  description: 'View one to eight clip-local frames in the final Film composition. Optional edits preview a candidate before applying it.',
  inputSchema: { cut: id, clip: id, frames: z.array(z.number().int().nonnegative()).min(1).max(8), edits: edits.optional() },
  annotations: { readOnlyHint: true },
}, async args => {
  const result = await request('preview', args);
  return { content: result.frames.flatMap(({ frame, mimeType, data }) => [
    { type: 'text', text: 'Frame ' + frame }, { type: 'image', data, mimeType },
  ]) };
});
await server.connect(new StdioServerTransport());

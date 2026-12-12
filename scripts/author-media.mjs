// SPDX-License-Identifier: MIT
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { clipThumbnail } from './clip-thumbnail.mjs';
import path from 'node:path';
import { readBackground } from '../studio/background-store.mjs';
import { json } from './author-http.mjs';

export async function serveMedia(req, res, url, dir, project) {
  if (url.pathname === '/media/clip-thumbnail' && req.method === 'GET') {
    const bytes = await clipThumbnail(dir, project.capture, url.searchParams);
    if (!bytes) return json(res, 404, { error: 'Clip thumbnail unavailable.' });
    res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Content-Length': bytes.length,
      'Cache-Control': 'private, max-age=31536000, immutable' });
    return res.end(bytes);
  }
  if (url.pathname.startsWith('/media/backgrounds/') && ['GET', 'HEAD'].includes(req.method)) {
    const id = url.pathname.slice('/media/backgrounds/'.length);
    const bytes = await readBackground(dir, id);
    const ext = path.extname(id).slice(1);
    res.writeHead(200, { 'Content-Type': 'image/' + (ext === 'jpg' ? 'jpeg' : ext), 'Content-Length': bytes.length,
      'Cache-Control': 'private, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff' });
    return res.end(req.method === 'HEAD' ? undefined : bytes);
  }
  const match = /^\/media\/(audio\/[a-f0-9]{64}\.wav|videos\/[a-f0-9]{64}\.mp4|takes\/[\w-]+\/(?:demo|preview)\.mp4|exports\/[\w-]+\/([a-z0-9-]+)-[\w-]+\.(mp4|webm))$/.exec(url.pathname);
  if (!match) return json(res, 404, { error: 'Media not found.' });
  const media = path.join(dir, match[1]);
  const { size } = await stat(media);
  let start = 0, end = size - 1;
  const headers = { 'Content-Type': media.endsWith('.wav') ? 'audio/wav' : media.endsWith('.webm') ? 'video/webm' : 'video/mp4', 'Accept-Ranges': 'bytes' };
  const range = req.headers.range;
  if (range) {
    const parts = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (parts && (parts[1] || parts[2])) {
      start = parts[1] ? Number(parts[1]) : Math.max(0, size - Number(parts[2]));
      end = parts[1] && parts[2] ? Math.min(Number(parts[2]), size - 1) : size - 1;
    } else start = size;
    if (start > end || start >= size) {
      res.writeHead(416, { 'Content-Range': 'bytes */' + size }); res.end(); return;
    }
    headers['Content-Range'] = `bytes ${start}-${end}/${size}`;
  }
  if (match[2]) {
    const active = Object.entries(project.exports).find(([, urlPath]) => urlPath === url.pathname);
    const name = active ? active[0] + path.extname(media) : path.basename(media);
    headers['Content-Disposition'] = `attachment; filename="${name}"`;
  }
  res.writeHead(range ? 206 : 200, { ...headers, 'Content-Length': end - start + 1 });
  if (req.method === 'HEAD') return res.end();
  const stream = createReadStream(media, { start, end });
  res.on('close', () => stream.destroy());
  stream.on('error', () => res.destroy());
  stream.pipe(res);
}

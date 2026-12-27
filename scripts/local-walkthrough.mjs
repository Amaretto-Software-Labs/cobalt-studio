// SPDX-License-Identifier: MIT

export const localWalkthrough = process.env.STUDIO_LOCAL_WALKTHROUGH === '1';

export function blocksWalkthroughRoute(pathname) {
  return localWalkthrough && (pathname.startsWith('/api/scenes/') || pathname.endsWith('-film') || ['/api/audio/report', '/api/script-agent', '/api/chat', '/api/record', '/api/export'].includes(pathname));
}

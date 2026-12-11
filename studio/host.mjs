// SPDX-License-Identifier: MIT
import { useSyncExternalStore } from 'react';

// The embedding host may implement fetch to route project and media operations.
// Local Studio uses the browser's normal same-origin transport.
export function hostFetch(input, init) {
  return globalThis.studioHost?.fetch ? globalThis.studioHost.fetch(input, init) : fetch(input, init);
}

export function hostCapability(name) {
  return globalThis.studioHost?.capabilities?.[name] ??
    (name !== 'replayFrames' || !globalThis.studioHost?.embedded);
}

export function hostMediaUrl(path) {
  return globalThis.studioHost?.mediaUrl ? globalThis.studioHost.mediaUrl(path) : path;
}

const staticCapabilities = () => () => {};

export function useHostCapability(name) {
  return useSyncExternalStore(globalThis.studioHost?.subscribeCapabilities ?? staticCapabilities,
    () => hostCapability(name));
}

// SPDX-License-Identifier: MIT
import { useEffect, useLayoutEffect, useRef } from 'react';

export function useElementUpdates(project, accept, recordUndo) {
  const handlers = useRef(null);
  useLayoutEffect(() => {
    handlers.current = { project, accept, recordUndo };
  });
  const take = !globalThis.studioHost && project?.capture?.uiReplaySha256 && project.capture.id;
  useEffect(() => {
    if (!take) return;
    let socket, retry, closed = false;
    function connect() {
      const url = new URL('/api/elements/events', location.origin);
      url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
      url.searchParams.set('take', take);
      url.searchParams.set('revision', handlers.current.project.chatRevision ?? '');
      socket = new WebSocket(url);
      socket.onmessage = event => {
        const change = JSON.parse(event.data);
        if (handlers.current.accept(change)) handlers.current.recordUndo(change);
      };
      socket.onclose = () => { if (!closed) retry = setTimeout(connect, 2000); };
    }
    connect();
    return () => { closed = true; clearTimeout(retry); socket.close(); };
  }, [take]);
}

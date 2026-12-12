// SPDX-License-Identifier: MIT
import { useCallback, useLayoutEffect, useRef } from 'react';

export function useEditorHost(host, unsaved, save) {
  const saveBeforeLeaving = useRef(null);
  const beforeLeave = useCallback(() => saveBeforeLeaving.current(), []);
  useLayoutEffect(() => {
    saveBeforeLeaving.current = () => unsaved ? save() : Promise.resolve(true);
  });
  useLayoutEffect(() => {
    if (typeof host?.setBeforeLeave !== 'function') return;
    host.setBeforeLeave(beforeLeave);
    return () => { host.setBeforeLeave(null); };
  }, [host, beforeLeave]);

  const setAccountMount = useCallback(element => { host.setAccountMount(element); }, [host]);
  const accountMount = typeof host?.setAccountMount === 'function' ? setAccountMount : undefined;
  const openProjects = typeof host?.openProjects === 'function'
    ? () => host.openProjects({ beforeSwitch: beforeLeave })
    : undefined;
  return { accountMount, openProjects };
}

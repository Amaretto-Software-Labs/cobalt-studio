// SPDX-License-Identifier: MIT
import React, { useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

export function useConfirmation() {
  const [prompt, setPrompt] = useState(null);
  function confirm(options) {
    return new Promise(resolve => setPrompt({ ...options, resolve }));
  }
  function finish(accepted) {
    setPrompt(null);
    prompt.resolve(accepted);
  }
  return [confirm, prompt && <ConfirmationDialog {...prompt} finish={finish} />];
}

function ConfirmationDialog({ title, message, confirmLabel, icon: Icon, finish }) {
  const dialog = useRef(null);
  const cancel = useRef(null);
  const titleId = useId();
  const messageId = useId();

  useLayoutEffect(() => {
    const element = dialog.current;
    element.showModal();
    cancel.current.focus();
    return () => element.close();
  }, []);

  return createPortal(<dialog className="script-dialog confirmation-dialog" ref={dialog} role="alertdialog"
    aria-labelledby={titleId} aria-describedby={messageId} onCancel={event => {
      event.preventDefault();
      finish(false);
    }}>
    <div className="dialog-heading">
      <h2 id={titleId}>{title}</h2>
      <button type="button" className="icon-button" aria-label="Close confirmation" onClick={() => finish(false)}><X size={18} /></button>
    </div>
    <p id={messageId}>{message}</p>
    <div className="dialog-actions">
      <button type="button" ref={cancel} className="button" onClick={() => finish(false)}>Cancel</button>
      <button type="button" className="button danger" onClick={() => finish(true)}><Icon size={15} />{confirmLabel}</button>
    </div>
  </dialog>, document.body);
}

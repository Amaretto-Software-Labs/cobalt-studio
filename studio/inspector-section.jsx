// SPDX-License-Identifier: MIT
import React, { useId, useState } from 'react';
import { ChevronRight } from 'lucide-react';

// Retain disclosure choices when the editor switches between timeline items.
const expanded = new Map();
export function InspectorSection(props) {
  return <Disclosure key={props.title} {...props} />;
}

function Disclosure({ title, children, action, className = '', initialOpen = true }) {
  const bodyId = useId();
  const [open, setOpen] = useState(() => expanded.get(title) ?? initialOpen);
  return <section className={'inspector-section disclosure ' + className}>
    <div className="disclosure-bar">
      <h3><button type="button" className="disclosure-heading" aria-expanded={open} aria-controls={bodyId} onClick={() => {
        expanded.set(title, !open);
        setOpen(!open);
      }}><ChevronRight size={14} aria-hidden="true" />{title}</button></h3>
      {open && action}
    </div>
    <div id={bodyId} hidden={!open} className="disclosure-body">{children}</div>
  </section>;
}

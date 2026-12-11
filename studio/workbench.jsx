// SPDX-License-Identifier: MIT
import React, { useState } from 'react';
import { PanelLeftClose, PanelLeftOpen, PanelRightClose, PanelRightOpen } from 'lucide-react';
import { clamp, ResizeDivider, useElementSize } from './resize-divider.jsx';

const labels = { beats: 'Clips', inspector: 'Inspector' };
const initial = {
  beats: { tab: 'Chat', open: true, width: 250, height: 310 },
  inspector: { tab: 'Inspector', open: true, width: 282, height: 360 },
};

export function usePanelLayout(chatAvailable) {
  const [panels, setPanels] = useState(initial);
  function change(id, patch) {
    setPanels(current => ({ ...current, [id]: { ...current[id], ...patch } }));
  }
  const visiblePanels = !chatAvailable && panels.beats.tab === 'Chat'
    ? { ...panels, beats: { ...panels.beats, tab: 'Clips' } } : panels;
  return { panels: visiblePanels, change };
}

export function PanelToggle({ id, layout }) {
  const open = layout.panels[id].open;
  const [Close, Open] = id === 'beats' ? [PanelLeftClose, PanelLeftOpen] : [PanelRightClose, PanelRightOpen];
  const label = (open ? 'Collapse ' : 'Expand ') + (layout.panels[id].tab || labels[id]);
  return <button type="button" className={'panel-toggle icon-button toggle-' + id} aria-label={label} title={label}
    aria-controls={'panel-' + id} aria-expanded={open} onClick={() => layout.change(id, { open: !open })}>
    <Close size={16} className="panel-close-icon" aria-hidden="true" />
    <Open size={16} className="panel-open-icon" aria-hidden="true" />
  </button>;
}

function SidePanel({ id, layout, compact, availableWidth, children }) {
  const panel = layout.panels[id];
  const dimension = compact ? 'height' : 'width';
  const min = compact ? 130 : id === 'beats' ? 164 : 190;
  const max = compact ? 620 : Math.min(540, Math.floor(availableWidth * 0.31));
  const size = clamp(panel[dimension], min, max);
  return (
    <div className={'side-panel side-' + id} style={{ [dimension]: panel.open ? size : 0 }} hidden={!panel.open}>
      <div className="panel-content" id={'panel-' + id}>{children}</div>
      <ResizeDivider label={panel.tab || labels[id]} controls={'panel-' + id} horizontal={compact}
        direction={compact || id === 'beats' ? 1 : -1} size={size} min={min} max={max}
        resize={value => layout.change(id, { [dimension]: value })} />
    </div>
  );
}

export function Workbench({ layout, busy, beats, inspector, timeline, children }) {
  const [ref, { width, height }] = useElementSize();
  const [timelineHeight, setTimelineHeight] = useState(194);
  const min = 108;
  const max = Math.max(min, Math.round(height - 190));
  const size = clamp(timelineHeight, min, max);
  const availableWidth = width || window.innerWidth;
  const sizing = { compact: availableWidth <= 850, availableWidth, layout };
  return (
    <main ref={ref} className="workbench" data-beats-open={layout.panels.beats.open} data-inspector-open={layout.panels.inspector.open} aria-busy={busy} style={{ '--timeline-height': size + 'px' }}>
      <div className="workspace-panes">
        <PanelToggle id="beats" layout={layout} />
        <PanelToggle id="inspector" layout={layout} />
        <SidePanel id="beats" {...sizing}>{beats}</SidePanel>
        {children}
        <SidePanel id="inspector" {...sizing}>{inspector}</SidePanel>
      </div>
      <div className="timeline-dock" id="timeline-dock">
        <ResizeDivider label="Timeline" controls="timeline-dock" horizontal direction={-1}
          size={size} min={min} max={max} resize={setTimelineHeight} />
        {timeline}
      </div>
    </main>
  );
}

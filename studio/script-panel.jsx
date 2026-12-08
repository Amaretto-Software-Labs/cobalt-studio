// SPDX-License-Identifier: MIT
import React from 'react';
import { ListVideo, MessagesSquare } from 'lucide-react';
import { PanelTabs } from './panel-tabs.jsx';
import { ScriptChat } from './script-agent.jsx';

export function ScriptPanel({ layout, beats, count, ...chat }) {
  const selected = layout.panels.beats.tab;
  return <PanelTabs className="script-panel" label="Script workspace" selected={selected}
    select={tab => layout.change('beats', { tab })} tabs={[
      { name: 'Chat', icon: MessagesSquare, panel: <ScriptChat {...chat} visible={selected === 'Chat' && layout.panels.beats.open} /> },
      { name: 'Clips', icon: ListVideo, count, panel: beats },
    ]} />;
}

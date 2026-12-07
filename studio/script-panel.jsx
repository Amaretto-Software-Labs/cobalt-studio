// SPDX-License-Identifier: MIT
import React from 'react';
import { ListVideo, MessagesSquare } from 'lucide-react';
import { ScriptChat } from './script-agent.jsx';

const tabs = ['Chat', 'Beats'];

export function ScriptPanel({ layout, beats, count, ...chat }) {
  const selected = layout.panels.beats.tab;
  function select(tab) { layout.change('beats', { tab }); }
  function navigate(event, index) {
    const next = { ArrowRight: 1 - index, ArrowLeft: 1 - index, Home: 0, End: 1 }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    select(tabs[next]);
    event.currentTarget.parentElement.children[next].focus();
  }
  return <div className="script-panel">
    <div role="tablist" aria-label="Script workspace" className="panel-title script-tabs">
      {tabs.map((tab, index) => <button key={tab} type="button" role="tab" id={'tab-' + tab}
        aria-controls={'pane-' + tab} aria-selected={selected === tab} tabIndex={selected === tab ? 0 : -1}
        onClick={() => select(tab)} onKeyDown={event => navigate(event, index)}>{tab === 'Chat' ? <MessagesSquare size={14} aria-hidden="true" /> : <ListVideo size={14} aria-hidden="true" />}{tab}
        {tab === 'Beats' && <span className="tab-count mono" aria-hidden="true">{count}</span>}
      </button>)}
    </div>
    <div role="tabpanel" id="pane-Beats" aria-labelledby="tab-Beats" hidden={selected !== 'Beats'}>{beats}</div>
    <div role="tabpanel" id="pane-Chat" aria-labelledby="tab-Chat" hidden={selected !== 'Chat'}>
      <ScriptChat {...chat} visible={selected === 'Chat' && layout.panels.beats.open} />
    </div>
  </div>;
}

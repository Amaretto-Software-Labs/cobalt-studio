// SPDX-License-Identifier: MIT
import React, { useState } from 'react';
import { ListVideo, MessagesSquare } from 'lucide-react';
import { PanelTabs } from './panel-tabs.jsx';
import { ScriptChat } from './script-agent.jsx';
import { hostCapability } from './host.mjs';

function AgentHandoff({ agent }) {
  const [client, setClient] = useState('chatgpt');
  const prompt = `Open my Studio project ${agent.projectUrl} using ${agent.mcpUrl}.`;
  return <section className="script-chat"><h2>Work with an agent</h2>
    <label>Agent <select value={client} onChange={event => setClient(event.target.value)}>
      <option value="chatgpt">ChatGPT</option><option value="other">Another MCP client</option>
    </select></label>
    {client === 'chatgpt' && <p><a href={agent.chatGptUrl ?? 'https://chatgpt.com/'} target="_blank" rel="noreferrer">Open ChatGPT</a></p>}
    <p>Connect your agent to the Studio MCP endpoint:</p><code>{agent.mcpUrl}</code>
    <p>Project: <code>{agent.projectUrl}</code></p>
    <p>Ask your agent to open this project and describe the changes you want.</p>
    <button type="button" className="button" onClick={() => navigator.clipboard.writeText(prompt)}>Copy prompt</button>
  </section>;
}

export function ScriptPanel({ layout, beats, count, ...chat }) {
  const chatEnabled = hostCapability('localAgent');
  const externalAgent = globalThis.studioHost?.externalAgent;
  const selected = !chatEnabled && !externalAgent && layout.panels.beats.tab === 'Chat' ? 'Clips' : layout.panels.beats.tab;
  return <PanelTabs className="script-panel" label="Script workspace" selected={selected}
    select={tab => layout.change('beats', { tab })} tabs={[
      ...(chatEnabled ? [{ name: 'Chat', icon: MessagesSquare, panel: <ScriptChat {...chat} visible={selected === 'Chat' && layout.panels.beats.open} /> }]
        : externalAgent ? [{ name: 'Chat', icon: MessagesSquare, panel: <AgentHandoff agent={externalAgent} /> }] : []),
      { name: 'Clips', icon: ListVideo, count, panel: beats },
    ]} />;
}

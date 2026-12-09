// SPDX-License-Identifier: MIT
import React, { useId, useState } from 'react';
import { Copy, ExternalLink, ListVideo, MessagesSquare } from 'lucide-react';
import { PanelTabs } from './panel-tabs.jsx';
import { ScriptChat } from './script-agent.jsx';
import { SelectMenu } from './select-menu.jsx';
import { hostCapability } from './host.mjs';

const agentClients = [
  { value: 'chatgpt', label: 'ChatGPT' },
  { value: 'other', label: 'Another MCP client' },
];

function CopyFeedback({ feedback, label }) {
  const active = feedback?.label === label;
  return <div role="status" className={active && feedback.failed ? 'agent-feedback error' : 'agent-feedback'}>
    {active && feedback.message}
  </div>;
}

function AgentAddress({ label, value, copy, feedback }) {
  const id = useId();
  return <div className="agent-address">
    <label htmlFor={id}>{label}</label>
    <div>
      <input id={id} type="text" readOnly value={value} title={value} />
      <button type="button" className="button" aria-label={'Copy ' + label} onClick={() => copy(value, label)}>
        <Copy size={14} aria-hidden="true" />
      </button>
    </div>
    <CopyFeedback feedback={feedback} label={label} />
  </div>;
}

function AgentHandoff({ agent }) {
  const [client, setClient] = useState('chatgpt');
  const [feedback, setFeedback] = useState(null);
  const titleId = useId();
  const endpoint = URL.parse(agent.mcpUrl, location.href);
  const local = /^(localhost|.*[.]localhost|127[.].*|0[.]0[.]0[.]0|\[::1\])$/.test(endpoint?.hostname ?? '');
  const supportsChatGpt = endpoint?.protocol === 'https:' && !local;
  const chatGpt = supportsChatGpt && client === 'chatgpt';
  const prompt = `Use Cobalt Studio to open this project: ${agent.projectUrl}`;
  async function copy(value, label) {
    try {
      await navigator.clipboard.writeText(value);
      setFeedback({ message: label + ' copied.', failed: false, label });
    } catch {
      setFeedback({ message: 'Clipboard unavailable. Select and copy the ' + label.toLowerCase() + '.', failed: true, label });
    }
  }

  return <section className="agent-handoff" aria-labelledby={titleId}>
    <h2 id={titleId}>Connect an agent</h2>
    {supportsChatGpt && <div className="agent-client">
      <span>Client</span>
      <SelectMenu label="Client" value={client} options={agentClients}
        onChange={value => { setClient(value); setFeedback(null); }} />
    </div>}
    {!supportsChatGpt && <p>Use an MCP client that can reach this server. ChatGPT requires a public HTTPS endpoint.</p>}

    <ol className="agent-steps">
      <li>
        <h3>Add the Studio server</h3>
        <p>{chatGpt ? 'In ChatGPT settings, add a custom MCP server. Paste the Studio server URL and sign in when prompted.'
          : 'Add a remote MCP server in your client. Paste the Studio server URL, select Streamable HTTP if asked, then sign in.'}</p>
        <AgentAddress label="Server URL" value={agent.mcpUrl} copy={copy} feedback={feedback} />
        {chatGpt && <a className="button primary agent-action" href={agent.chatGptUrl ?? 'https://chatgpt.com/'} target="_blank" rel="noreferrer">
          Open ChatGPT <ExternalLink size={13} aria-hidden="true" />
        </a>}
      </li>
      <li>
        <h3>Open this project</h3>
        <p>{chatGpt ? 'Select the Studio plugin in a chat. Paste the prompt and describe what you want to change.'
          : 'Paste the prompt into your client, then describe what you want to change.'}</p>
        <AgentAddress label="Project URL" value={agent.projectUrl} copy={copy} feedback={feedback} />
        <button type="button" className={`button agent-action${chatGpt ? '' : ' primary'}`} onClick={() => copy(prompt, 'Prompt')}>
          <Copy size={14} aria-hidden="true" /> Copy prompt
        </button>
        <CopyFeedback feedback={feedback} label="Prompt" />
        {feedback?.failed && feedback.label === 'Prompt' && <textarea readOnly aria-label="Prompt" value={prompt} />}
      </li>
    </ol>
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

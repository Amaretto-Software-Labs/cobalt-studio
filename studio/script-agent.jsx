// SPDX-License-Identifier: MIT
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ClaudeCodeIcon, CodexIcon } from './agent-icons.jsx';
import { SelectMenu } from './select-menu.jsx';
import { LoaderCircle, Send, Square } from 'lucide-react';
import { parseStoryboard, requestProject } from './project.js';

const agents = [
  { value: 'codex', label: 'Codex', icon: CodexIcon },
  { value: 'claude', label: 'Claude Code', icon: ClaudeCodeIcon },
];

function agentLabel({ label, icon: Icon }) {
  return <span className="composer-agent-label"><Icon />{label}</span>;
}

export function ScriptChat({ script, cutId, cutDrafts, apply, disabled, visible, saving, onWorking }) {
  const [provider, setProvider] = useState(() => localStorage.getItem('studio-chat-agent') === 'claude' ? 'claude' : 'codex');
  const label = provider === 'claude' ? 'Claude Code' : 'Codex';
  const [input, setInput] = useState('');
  const [pendingTurn, setPendingTurn] = useState(null);
  const [working, setWorking] = useState(false);
  const request = useRef(null);
  const applyLatest = useRef(apply);
  const log = useRef(null);
  const history = useMemo(() => {
    try {
      const turns = parseStoryboard(script).conversation;
      return Array.isArray(turns) ? turns.filter(turn => typeof turn?.instruction === 'string' && typeof turn.reply === 'string') : [];
    } catch { return []; }
  }, [script]);
  const turns = pendingTurn?.base === script ? [...history, pendingTurn] : history;

  useLayoutEffect(() => { applyLatest.current = apply; }, [apply]);
  useLayoutEffect(() => () => request.current?.abort(), [script, disabled]);
  useEffect(() => {
    if (visible && log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [pendingTurn, history, visible]);

  async function send(retryTurn) {
    const instruction = retryTurn?.instruction ?? input.trim();
    const turnProvider = retryTurn?.provider ?? provider;
    if (working || saving || request.current || !instruction || disabled) return;
    const controller = new AbortController();
    request.current = controller;
    setWorking(true);
    onWorking(true);
    if (!retryTurn) setInput('');
    const turn = { instruction, provider: turnProvider, base: script };
    setPendingTurn(turn);
    try {
      const { conversation = [], ...storyboard } = parseStoryboard(script);
      const result = await requestProject('script-agent', {
        provider: turnProvider, instruction, history: conversation, storyboard, cutId, cutDrafts,
      }, controller.signal);
      controller.signal.throwIfAborted();
      request.current = null;
      setPendingTurn({ ...turn, reply: result.summary });
      const revised = { ...(result.storyboard ?? storyboard), conversation: [...conversation, { instruction, provider: turnProvider, reply: result.summary }] };
      const saved = await applyLatest.current(revised, Boolean(result.storyboard), result.baseStoryboard, result.cutEditorial);
      if (saved) setPendingTurn(null);
      else setPendingTurn({ ...turn, error: 'Could not save this turn. See the Studio status and try again.' });
    } catch (error) {
      setPendingTurn({ ...turn, error: controller.signal.aborted ? 'Request stopped.' : error.message });
    } finally {
      request.current = null;
      setWorking(false);
      onWorking(false);
    }
  }

  return (
    <div className="script-chat">
      <div className="chat-log" ref={log} role="log" aria-label="Script conversation" aria-live="polite">
        {!turns.length && <p className="chat-empty">Ask about this script or describe an edit. Changes update the timeline automatically.</p>}
        {turns.map((turn, index) => <div className="chat-turn" key={index}>
          <div className="chat-message from-user"><strong>You</strong><p>{turn.instruction}</p></div>
          <div className="chat-message"><strong>{turn.provider === 'claude' ? 'Claude Code' : 'Codex'}</strong>
            {turn.error ? <><p className="dialog-error">{turn.error}</p>
              <button type="button" className="button" disabled={disabled || working || saving} onClick={() => void send(turn)}>Retry message</button></> : turn.reply ? <p>{turn.reply}</p>
              : <p className="chat-working"><LoaderCircle size={13} className="spin" /> Working…</p>}
          </div>
        </div>)}
      </div>
      <form className="chat-composer" onSubmit={event => { event.preventDefault(); void send(); }}>
        <textarea aria-label={'Message ' + label} value={input} maxLength={8000} rows={1}
          placeholder={'Message ' + label + '…'} onChange={event => setInput(event.target.value)}
          onKeyDown={event => {
            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault(); void send();
            }
          }} />
        <div className="composer-tools">
          <SelectMenu label="Agent" className="composer-agent" value={provider} disabled={working || disabled}
            options={agents} renderLabel={agentLabel} onChange={next => {
              setProvider(next);
              localStorage.setItem('studio-chat-agent', next);
            }} />
          {working && !disabled
            ? <button className="button" type="button" aria-label="Stop" title="Stop" onClick={() => request.current?.abort()}><Square size={13} aria-hidden="true" /></button>
            : <button className="button primary" type="submit" aria-label="Send" title="Send" disabled={disabled || saving || working || !input.trim()}><Send size={14} aria-hidden="true" /></button>}
        </div>
      </form>
    </div>
  );
}

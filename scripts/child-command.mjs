// SPDX-License-Identifier: MIT
import { promisify } from 'node:util';
import { execFile, spawn } from 'node:child_process';
import path from 'node:path';

// A workstation may supply its own resource check. Project media cannot set it.
export function commandWithGuard(command, args) {
  const guard = process.env.STUDIO_COMMAND_GUARD;
  if (guard && !path.isAbsolute(guard)) throw new Error('Use an absolute command guard path.');
  return guard ? [guard, ['--', command, ...args]] : [command, args];
}

const invoke = promisify(execFile);
export function runChecked(command, args, options = {}) {
  return invoke(...commandWithGuard(command,args),options);
}

export function launch(command, args, options) {
  return spawn(...commandWithGuard(command,args),options);
}

export function watchChild(child, signal, timeoutMs, grace = 2000) {
  let reason, log = '';
  const stop = () => {
    if (escalation || child.exitCode !== null || child.signalCode !== null || !child.pid) return;
    escalation = setTimeout(() => {
      if (child.exitCode !== null || child.signalCode !== null) return;
      try { process.kill(process.platform === 'win32' ? child.pid : -child.pid, 'SIGKILL'); }
      catch (e) { if (e.code !== 'ESRCH') throw e; }
    }, grace);
    child.stdin?.destroy();
    child.stdout?.destroy();
    if (process.platform === 'win32') child.kill();
    else {
      try { process.kill(-child.pid, 'SIGTERM'); }
      catch (e) { if (e.code !== 'ESRCH') throw e; }
    }
  };
  let escalation;
  const cancel = () => { reason = new Error('Scene operation cancelled.'); stop(); };
  child.stderr.on('data', chunk => { log = (log + chunk).slice(-2000); });
  child.stdin?.on('error', () => {}); // Child exit communicates the underlying failure.
  const timeout = setTimeout(() => { reason = new Error('Scene operation timed out.'); stop(); }, timeoutMs);
  const done = new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('close', code => {
      clearTimeout(timeout);
      clearTimeout(escalation);
      signal?.removeEventListener('abort', cancel);
      if (reason) reject(reason);
      else if (code !== 0) reject(new Error(log.trim() || 'Scene process exited with code ' + code));
      else resolve();
    });
  });
  done.catch(() => {}); // A pipe can close before the caller finishes draining it.
  signal?.addEventListener('abort', cancel, { once: true });
  if (signal?.aborted) cancel();
  return { done, stop };
}

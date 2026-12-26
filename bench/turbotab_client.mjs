// A minimal MCP client for driving TurboTab from Node.
import { spawn } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const TURBOTAB = join(dirname(fileURLToPath(import.meta.url)), '..', 'turbotab');

/** Starts `turbotab mcp` and returns functions that call its tools. */
export function startTurboTab(args = [], env = {}) {
  const child = spawn(TURBOTAB, ['mcp', ...args], { stdio: ['pipe', 'pipe', 'inherit'], env: { ...process.env, ...env } });
  let buffer = '', next = 1; const waiting = new Map();
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', d => {
    buffer += d;
    for (let i; (i = buffer.indexOf('\n')) >= 0; buffer = buffer.slice(i + 1)) {
      const m = JSON.parse(buffer.slice(0, i)); waiting.get(m.id)?.(m); waiting.delete(m.id);
    }
  });
  child.on('exit', () => { for (const f of waiting.values()) f({ error: { message: 'TurboTab exited' } }); });
  const request = (method, params) => new Promise(r => { const id = next++; waiting.set(id, r); child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n'); });
  const call = async (name, args = {}) => {
    const m = await request('tools/call', { name, arguments: args });
    if (m.error) return { text: m.error.message, failed: true };
    const c = m.result.content[0];
    return { text: c.text ?? '', data: c.data, failed: !!m.result.isError };
  };
  const stop = () => new Promise(r => { child.on('exit', r); child.stdin.end(); });
  return { child, request, call, stop };
}

// A minimal client for tools that speak MCP over stdio. Counts the tool calls it makes.
import { spawn } from 'node:child_process';

/** Starts an MCP server and returns `call`, which gives a tool's text and throws when the tool fails, and `callWithPictures`, which never throws. */
export async function startMcpTool(command, args, options) {
  const child = spawn(command, args, { stdio: ['pipe', 'pipe', 'ignore'], ...options });
  let buffer = '', next = 1; const waiting = new Map();
  const send = m => child.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...m }) + '\n');
  child.stdout.setEncoding('utf8').on('data', d => {
    buffer += d;
    for (let i; (i = buffer.indexOf('\n')) >= 0; buffer = buffer.slice(i + 1)) {
      const m = JSON.parse(buffer.slice(0, i));
      if (m.method === 'roots/list') send({ id: m.id, result: { roots: [] } }); else waiting.get(m.id)?.(m);
    }
  });
  child.on('exit', () => { for (const answer of waiting.values()) answer({ error: { message: 'the MCP server stopped' } }); waiting.clear(); });
  const request = (method, params) => new Promise(r => { waiting.set(next, r); send({ id: next++, method, params }); });
  const client = {
    child, calls: 0,
    /** What the server asks its clients to tell the agent. */
    instructions: '',
    async call(name, args = {}) {
      client.calls++;
      const m = await request('tools/call', { name, arguments: args });
      const text = m.result?.content.map(c => c.text ?? '').join('\n') ?? '';
      if (m.error || m.result.isError) throw new Error(`MCP tool ${name} failed: ${m.error?.message ?? text}`);
      return text;
    },
    /** What an agent would see, also when the tool fails. Pictures are base64. No answer within `limitMs` counts as a failure. */
    async callWithPictures(name, args = {}, limitMs = 120_000) {
      client.calls++;
      const late = new Promise(r => { setTimeout(r, limitMs, { error: { message: `no answer within ${limitMs / 1000} seconds` } }).unref(); });
      const m = await Promise.race([request('tools/call', { name, arguments: args }), late]), parts = m.result?.content ?? [];
      if (m.error) return { text: 'Error: ' + m.error.message, pictures: [], failed: true };
      return { text: parts.filter(c => c.type === 'text').map(c => c.text).join('\n'), pictures: parts.filter(c => c.type === 'image').map(c => c.data), failed: !!m.result.isError };
    },
    listTools: async () => (await request('tools/list', {})).result.tools,
    stop: () => new Promise(r => { child.once('exit', r); child.stdin.end(); setTimeout(() => child.kill(), 3000).unref(); }),
  };
  const started = await request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'bench', version: '0' } });
  client.instructions = started.result?.instructions ?? '';
  send({ method: 'notifications/initialized' });
  return client;
}

/** The longest wait for a quiet network, for the variants of tools that leave the waiting to their caller. */
export const QUIET_NETWORK_LIMIT_MS = 5000;

/** The roles a step can act on. A field and a button often have the same name. */
const ROLES_OF_STEP = { type: 'textbox|searchbox|combobox', select: 'combobox|select|listbox', check: 'checkbox', click: 'button|link|checkbox|menuitemradio|menuitem|option|clickable' };

/** The reference that a page listing gives to the control of a step. `pattern` writes the tool's own notation around the role and the name, and captures the reference. */
export function controlReference(listing, step, pattern) {
  const name = step.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), found = listing.match(new RegExp(pattern(`(?:${ROLES_OF_STEP[step.do]})`, `\\s*${name}\\s*`), 'm'));
  if (!found) throw new Error(`Benchmark driver found no control called ${step.name}`);
  return found[1];
}

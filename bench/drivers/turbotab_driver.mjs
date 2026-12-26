// Drives TurboTab through its MCP server, the way an agent does.
import { fileURLToPath } from 'node:url';
import { controlReference, startMcpTool } from './mcp_tool_client.mjs';

const verbs = { type: 'type', select: 'select', check: 'click', click: 'click' };

/** Starts TurboTab. `act` sends every step in one call and gets the changes back. */
export async function startTurboTabDriver({ browser, home }) {
  const mcp = await startMcpTool(fileURLToPath(new URL('../../turbotab', import.meta.url)), ['mcp', '--allow-private', '127.0.0.1', ...process.env.BENCH_WHOLE_PAGES ? ['--no-answer-limit'] : []], { env: { PATH: process.env.PATH, HOME: home, TMPDIR: home, TURBOTAB_BROWSER: browser } });
  let page = '';
  const target = s => controlReference(page, s, (role, name) => `\\[(\\d+) ${role} "${name}"`);
  return {
    mcp, processPattern: /\/turbotab mcp/,
    open: async url => page = await mcp.call('open', { url }),
    observe: async whole => page = await mcp.call('look', whole ? { all: true } : {}),
    act: async steps => page = await mcp.call('act', { steps: steps.map(s => `${verbs[s.do]} ${target(s)}${s.text ? ' ' + s.text : ''}${s.enter ? '\npress Enter' : ''}`).join('\n') }),
    stop: mcp.stop,
  };
}

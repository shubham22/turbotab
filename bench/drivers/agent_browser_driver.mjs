// Drives Vercel's agent-browser through its command line and background daemon.
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { controlReference, QUIET_NETWORK_LIMIT_MS } from './mcp_tool_client.mjs';

const verbs = { type: 'fill', select: 'select', check: 'check', click: 'click' };

/** Starts agent-browser. Each call sends its actions and a snapshot as one `batch` process. The `idle` variant waits until the network is quiet before the snapshot. */
export async function startAgentBrowserDriver({ browser, home, variant }) {
  const bin = fileURLToPath(new URL(`../.tools/agent-browser/node_modules/@agent-browser/cli-darwin-${process.arch}/bin/agent-browser`, import.meta.url));
  const env = { PATH: process.env.PATH, HOME: home, TMPDIR: home, AGENT_BROWSER_SOCKET_DIR: home, AGENT_BROWSER_EXECUTABLE_PATH: browser, AGENT_BROWSER_SESSION: 'bench', AGENT_BROWSER_NO_VERSION_CHECK: '1' };
  const mcp = { calls: 0 }; let page = '';
  const run = (args, input = '') => new Promise((done, fail) => {
    mcp.calls++;
    execFile(bin, args, { env, maxBuffer: 1 << 26 }, (e, out, err) => e ? fail(new Error(`agent-browser failed: ${err || out || e.message}`)) : done(out)).stdin.end(input);
  });
  const waits = variant === 'idle' ? [['wait', '--load', 'networkidle', '--timeout', String(QUIET_NETWORK_LIMIT_MS)]] : [];
  const batch = async commands => page = await run(['batch', '--bail'], JSON.stringify([...commands, ...waits, ['snapshot']])).catch(e => {
    if (waits.length && e.message.includes("waiting for load state 'networkidle'")) return run(['snapshot']); // The network did not get quiet.
    throw e;
  });
  return {
    mcp, processPattern: /agent-browser/,
    open: url => batch([['open', url]]),
    observe: async () => page = await run(['snapshot']),
    act: steps => batch(steps.flatMap(s => [[verbs[s.do], '@' + controlReference(page, s, (role, name) => `${role} "${name}"[^\\n]*?ref=(\\w+)`), ...(s.text ? [s.text] : [])], ...(s.enter ? [['press', 'Enter']] : [])])),
    stop: () => run(['close']),
  };
}

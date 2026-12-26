// The tools the benchmark compares, and how to start a host process for each.
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const here = name => fileURLToPath(new URL(name, import.meta.url));

/** The Chromium build every tool drives, unless BENCH_BROWSER names another one. */
export const BENCH_BROWSER = process.env.BENCH_BROWSER ?? homedir() + '/Library/Caches/ms-playwright/chromium-1228/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing';

const node = (tool, variant = '') => [process.execPath, [here('driver_host.mjs'), tool, variant]];
const python = (venv, variant) => [here(`.tools/browser-use/${venv}/bin/python`), [here('browser_use_host.py'), variant]];

/** Every measured configuration. `fast` ones turn off waits with settings the tool documents. `idle` ones add the tool's own wait for a quiet network, because the tool leaves the waiting to its caller. */
export const BENCHMARK_TOOLS = {
  'turbotab': { label: 'TurboTab', host: node('turbotab'), install: ['../turbotab'] },
  'browser-use': { label: 'Browser Use 1.0.12', host: python('venv', 'current'), inHostProcess: true, install: ['.tools/browser-use/venv'] },
  'browser-use-classic': { label: 'Browser Use 0.13.14', host: python('venv-classic', 'classic'), inHostProcess: true, install: ['.tools/browser-use/venv-classic'] },
  'stagehand': { label: 'Stagehand 4.5.0 (Browserbase)', host: node('stagehand'), inHostProcess: true, install: ['.tools/browserbase/node_modules'] },
  'stagehand-idle': { label: 'Stagehand 4.5.0, quiet network', host: node('stagehand', 'idle'), inHostProcess: true, install: ['.tools/browserbase/node_modules'] },
  'agent-browser': { label: 'agent-browser 0.45.1', host: node('agent-browser'), install: ['.tools/agent-browser/node_modules'] },
  'agent-browser-idle': { label: 'agent-browser 0.45.1, quiet network', host: node('agent-browser', 'idle'), install: ['.tools/agent-browser/node_modules'] },
  'playwright-mcp': { label: 'Playwright MCP 0.0.88', host: node('playwright-mcp'), install: ['.tools/playwright-mcp/node_modules'] },
  'playwright-mcp-fast': { label: 'Playwright MCP 0.0.88, no waits', host: node('playwright-mcp', 'fast'), install: ['.tools/playwright-mcp/node_modules'] },
  'chrome-devtools-mcp': { label: 'chrome-devtools-mcp 1.17.0', host: node('chrome-devtools-mcp'), install: ['.tools/chrome-devtools-mcp/node_modules'] },
};

/** A tool that has not answered after this many milliseconds has failed the run. */
const ANSWER_LIMIT_MS = 60000;

/** Process ids started with the empty home folder of one tool host, its browser included. */
export const processIdsOfHome = home => execFileSync('ps', ['-axEo', 'pid=,command='], { maxBuffer: 1 << 26 }).toString().split('\n').filter(l => l.includes(home)).map(l => +l.trim().split(' ')[0]);

/** Starts the host process of one tool in an empty home folder, so no personal settings or keys reach it. With `showsWholePages`, the tools that cut long answers send them whole. After a freeze, `send` answers with an error and `isFrozen()` is true. */
export function startToolHost(tool, { showsWholePages = false } = {}) {
  const home = mkdtempSync('/tmp/vb-'); mkdirSync(home + '/out');
  const [command, args] = BENCHMARK_TOOLS[tool].host;
  const child = spawn(command, args, { stdio: ['pipe', 'pipe', process.env.BENCH_DEBUG ? 'inherit' : 'ignore'], env: {
    PATH: process.env.PATH, HOME: home, TMPDIR: home, BENCH_HOME: home, BENCH_BROWSER, BH_RUNTIME_DIR: home, BH_TMP_DIR: home,
    ANONYMIZED_TELEMETRY: 'false', BROWSER_USE_CLOUD_SYNC: 'false', BH_TELEMETRY: '0', BH_UPDATE_CHECK: '0', BROWSER_USE_VERSION_CHECK: 'false',
    ...showsWholePages && { BENCH_WHOLE_PAGES: '1' },
  } });
  const answers = []; let wake, frozen = false;
  createInterface({ input: child.stdout }).on('line', l => { answers.push(JSON.parse(l)); wake?.(); });
  child.on('exit', () => { answers.push({ ms: 0, text: '', calls: 0, error: 'host process exited' }); wake?.(); });
  const send = async message => {
    if (frozen) return { ms: 0, text: '', calls: 0, error: 'no answer within 60 s' };
    child.stdin.write(JSON.stringify(message) + '\n');
    const limit = setTimeout(() => { frozen = true; answers.push({ ms: ANSWER_LIMIT_MS, text: '', calls: 0, error: 'no answer within 60 s' }); wake?.(); }, ANSWER_LIMIT_MS);
    while (!answers.length) await new Promise(r => wake = r);
    clearTimeout(limit);
    return answers.shift();
  };
  const stop = async () => {
    if (!frozen) await send({ op: 'stop' });
    if (frozen) for (const pid of processIdsOfHome(home)) if (pid !== process.pid) try { process.kill(pid, 'SIGKILL'); } catch {} // It may have ended by itself.
    rmSync(home, { recursive: true, force: true, maxRetries: 5 });
  };
  return { child, home, send, stop, isFrozen: () => frozen };
}

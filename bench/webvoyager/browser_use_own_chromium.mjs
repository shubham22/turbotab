// Starts Browser Use's MCP server on a Chromium of its own, so it never looks for the Chrome of the person at the computer.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { BENCH_BROWSER, processIdsOfHome } from '../benchmark_tools.mjs';
import { startMcpTool } from '../drivers/mcp_tool_client.mjs';

const BROWSER_USE_PROGRAM = fileURLToPath(new URL('../.tools/browser-use/venv/bin/browser-use', import.meta.url));

/** Starts Browser Use without telemetry, cloud or sign-in tools. Its files live in an empty home folder that `stop` removes. */
export async function startBrowserUseMcp(folder) {
  const home = mkdtempSync('/tmp/vb-'), profile = home + '/profile', portFile = profile + '/DevToolsActivePort';
  const chromium = spawn(BENCH_BROWSER, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--password-store=basic', '--use-mock-keychain', '--mute-audio', '--window-size=1280,900', 'about:blank'], { stdio: 'ignore' });
  for (let i = 0; !existsSync(portFile) || !readFileSync(portFile, 'utf8').includes('\n'); i++) { if (i > 200) throw new Error('Chromium for Browser Use did not open its port'); await new Promise(r => setTimeout(r, 50)); }
  const port = readFileSync(portFile, 'utf8').split('\n')[0];
  const client = await startMcpTool(BROWSER_USE_PROGRAM, ['--cli-mcp'], { cwd: folder, env: {
    PATH: process.env.PATH, HOME: home, TMPDIR: home, BU_CDP_URL: `http://127.0.0.1:${port}`, BH_RUNTIME_DIR: home, BH_TMP_DIR: home, BH_OWNER_PID: String(process.pid),
    ANONYMIZED_TELEMETRY: 'false', BH_TELEMETRY: '0', BROWSER_USE_OFFLINE: '1', BROWSER_USE_NO_UPDATE_CHECK: '1', BH_UPDATE_CHECK: '0', BH_OPEN_LIVE_URL: '0',
  } });
  const { listTools, stop } = client;
  client.listTools = async () => (await listTools()).filter(t => !['browser_login', 'browser_feedback'].includes(t.name));
  client.stop = async () => {
    await stop(); chromium.kill();
    for (const pid of processIdsOfHome(home)) if (pid !== process.pid) try { process.kill(pid); } catch {} // It may have ended by itself.
    await new Promise(r => setTimeout(r, 300)); rmSync(home, { recursive: true, force: true, maxRetries: 5 });
  };
  return client;
}

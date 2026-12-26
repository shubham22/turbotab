// Runs one tool in its own process. Reads JSON lines on stdin, answers with the text and the time it took.
import { createInterface } from 'node:readline';
import { startAgentBrowserDriver } from './drivers/agent_browser_driver.mjs';
import { startChromeDevtoolsMcpDriver } from './drivers/chrome_devtools_mcp_driver.mjs';
import { startPlaywrightMcpDriver } from './drivers/playwright_mcp_driver.mjs';
import { startStagehandDriver } from './drivers/stagehand_driver.mjs';
import { startTurboTabDriver } from './drivers/turbotab_driver.mjs';

const starters = { 'turbotab': startTurboTabDriver, 'playwright-mcp': startPlaywrightMcpDriver, 'chrome-devtools-mcp': startChromeDevtoolsMcpDriver, 'agent-browser': startAgentBrowserDriver, 'stagehand': startStagehandDriver };
const [, , tool, variant] = process.argv;
let driver;
for await (const line of createInterface({ input: process.stdin })) {
  const { op, url, steps, whole } = JSON.parse(line), started = performance.now(), before = driver?.mcp.calls ?? 0;
  let text = '', error;
  try {
    if (op === 'start') { driver = await starters[tool]({ browser: process.env.BENCH_BROWSER, home: process.env.BENCH_HOME, variant }); text = await driver.open(url); }
    if (op === 'open') text = await driver.open(url);
    if (op === 'observe') text = await driver.observe(whole);
    if (op === 'act') text = await driver.act(steps);
    if (op === 'stop') await driver.stop();
  } catch (e) { error = String(e.message ?? e); }
  console.log(JSON.stringify({ ms: performance.now() - started, text, error, calls: (driver?.mcp.calls ?? 0) - before }));
  if (op === 'stop') process.exit();
}

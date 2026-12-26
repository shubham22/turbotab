// The browser tools that the WebVoyager run compares. All of them drive the same headless Chromium with their default settings.
import { fileURLToPath } from 'node:url';
import { BENCH_BROWSER } from '../benchmark_tools.mjs';
import { startMcpTool } from '../drivers/mcp_tool_client.mjs';
import { startBrowserUseMcp } from './browser_use_own_chromium.mjs';

const fromRepo = path => fileURLToPath(new URL('../../' + path, import.meta.url));

/** For each browser tool, how to start its MCP server, open an address and take a screenshot for the judge. */
export const COMPARED_BROWSER_TOOLS = {
  'turbotab': {
    start: folder => startMcpTool(fromRepo('turbotab'), ['mcp', '--browser', BENCH_BROWSER], { cwd: folder }),
    open: url => ['open', { url }], picture: ['shot', {}],
  },
  'playwright-mcp': {
    start: folder => startMcpTool(process.execPath, [fromRepo('bench/.tools/playwright-mcp/node_modules/@playwright/mcp/cli.js'), '--headless', '--isolated', '--executable-path', BENCH_BROWSER, '--output-dir', folder + '/playwright-files'], { cwd: folder }),
    open: url => ['browser_navigate', { url }], picture: ['browser_take_screenshot', {}],
  },
  'browser-use': {
    start: startBrowserUseMcp,
    open: url => ['browser_exec', { code: `new_tab(${JSON.stringify(url)})\nwait_for_load()\nprint(page_info())` }], picture: ['browser_screenshot', {}],
  },
};

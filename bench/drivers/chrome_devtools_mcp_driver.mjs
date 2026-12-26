// Drives Google's chrome-devtools-mcp. It has one configuration, its waits cannot be turned off.
import { fileURLToPath } from 'node:url';
import { controlReference, startMcpTool } from './mcp_tool_client.mjs';

/** Starts chrome-devtools-mcp. The last action asks for the snapshot, which saves a call. */
export async function startChromeDevtoolsMcpDriver({ browser, home }) {
  const cli = fileURLToPath(new URL('../.tools/chrome-devtools-mcp/node_modules/chrome-devtools-mcp/out/Default/gen/src/bin/chrome-devtools-mcp.js', import.meta.url));
  const mcp = await startMcpTool(process.execPath, [cli, '--headless', '--isolated', '--viewport', '1280x720', '--executablePath', browser, '--no-usage-statistics', '--no-performance-crux'], { cwd: home, env: { PATH: process.env.PATH, HOME: home, TMPDIR: home, CHROME_DEVTOOLS_MCP_NO_UPDATE_CHECKS: '1' } });
  let page = '', pageId;
  const uid = s => controlReference(page, s, (role, name) => `uid=(\\S+) ${role} "${name}"`);
  const observe = async () => page = await mcp.call('take_snapshot', { pageId });
  return {
    mcp, processPattern: /chrome-devtools-mcp/, observe,
    async open(url) {
      pageId ??= Number((await mcp.call('list_pages')).match(/^(\d+):/m)[1]);
      await mcp.call('navigate_page', { pageId, type: 'url', url });
      return observe();
    },
    async act(steps) {
      const fields = steps.filter(s => s.do !== 'click'), clicks = steps.filter(s => s.do === 'click'), enter = steps.some(s => s.enter);
      let text = '';
      if (fields.length) text = await mcp.call('fill_form', { pageId, elements: fields.map(s => ({ uid: uid(s), value: s.text ?? 'true' })), includeSnapshot: !clicks.length && !enter });
      if (enter) text = await mcp.call('press_key', { pageId, key: 'Enter', includeSnapshot: true });
      for (const [i, s] of clicks.entries()) text = await mcp.call('click', { pageId, uid: uid(s), includeSnapshot: i === clicks.length - 1 });
      return page = text;
    },
    stop: mcp.stop,
  };
}

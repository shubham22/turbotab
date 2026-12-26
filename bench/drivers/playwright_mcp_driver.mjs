// Drives Microsoft's Playwright MCP. The `fast` variant removes its documented waits.
// By default every action also writes a snapshot to a file and returns a link. The driver turns that off and asks for the snapshot itself, which is faster.
import { fileURLToPath } from 'node:url';
import { controlReference, startMcpTool } from './mcp_tool_client.mjs';

const kinds = { type: 'textbox', select: 'combobox', check: 'checkbox' };

/** Starts Playwright MCP. Forms go through `browser_fill_form`, its batch call. */
export async function startPlaywrightMcpDriver({ browser, home, variant }) {
  const cli = fileURLToPath(new URL('../.tools/playwright-mcp/node_modules/@playwright/mcp/cli.js', import.meta.url));
  const fast = variant === 'fast' ? ['--timeout-settle', '0', '--codegen', 'none', '--image-responses', 'omit', '--no-webmcp'] : [];
  const mcp = await startMcpTool(process.execPath, [cli, '--headless', '--isolated', '--executable-path', browser, '--output-dir', home + '/out', '--snapshot-mode', 'none', ...fast], { cwd: home, env: { PATH: process.env.PATH, HOME: home, TMPDIR: home } });
  let page = '';
  const observe = async () => page = await mcp.call('browser_snapshot');
  const ref = s => controlReference(page, s, (role, name) => `${role} "${name}"[^\\n]*?\\[ref=(\\w+)\\]`);
  return {
    mcp, processPattern: /playwright\/mcp\/cli/, observe,
    open: async url => { await mcp.call('browser_navigate', { url }); return observe(); },
    async act(steps) {
      const fields = steps.filter(s => s.do !== 'click'), clicks = steps.filter(s => s.do === 'click');
      if (fields.length === 1 && fields[0].do === 'type') await mcp.call('browser_type', { target: ref(fields[0]), text: fields[0].text, submit: !!fields[0].enter });
      else if (fields.length) await mcp.call('browser_fill_form', { fields: fields.map(s => ({ target: ref(s), name: s.name, type: kinds[s.do], value: s.text ?? 'true' })) });
      for (const s of clicks) await mcp.call('browser_click', { target: ref(s) });
      return observe();
    },
    stop: mcp.stop,
  };
}

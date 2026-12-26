// Drives Browserbase's Stagehand in local mode, in this process, without a model.
import { fileURLToPath } from 'node:url';
import { controlReference, QUIET_NETWORK_LIMIT_MS } from './mcp_tool_client.mjs';

/** Starts Stagehand. Steps run in `experimentalBatch`, its fastest documented path. The `idle` variant waits until the network is quiet before each snapshot. */
export async function startStagehandDriver({ browser: executablePath, variant }) {
  const { localBrowser, Stagehand } = await import(fileURLToPath(new URL('../.tools/browserbase/node_modules/@browserbasehq/stagehand/dist/index.mjs', import.meta.url)));
  const browser = await localBrowser.launch({ executablePath, headless: true });
  const stagehand = await Stagehand.create({ browser, logging: { level: 'off' } });
  const page = (await browser.context.pages())[0]; const mcp = { calls: 0 }; let last;
  const waitForQuietNetwork = async () => { if (variant === 'idle') await page.waitForLoadState('networkidle', QUIET_NETWORK_LIMIT_MS).catch(() => {}); }; // It may never get quiet.
  const listed = snapshot => (last = snapshot).formattedTree;
  const selector = s => 'xpath=' + last.xpathMap[controlReference(last.formattedTree, s, (role, name) => `\\[(\\d+-\\d+)\\] ${role}: ${name}$`)];
  return {
    mcp, processPattern: null,
    async open(url) { mcp.calls++; await page.goto(url); await waitForQuietNetwork(); return listed(await page.snapshot()); },
    async observe() { mcp.calls++; return listed(await page.snapshot()); },
    async act(steps) {
      mcp.calls++;
      const after = await stagehand.experimentalBatch(async ({ page }, { steps, snapshots }) => {
        for (const s of steps) {
          const control = page.locator(s.selector);
          if (s.do === 'type') await control.fill(s.text); else if (s.do === 'select') await control.selectOption([s.text]); else await control.click();
          if (s.enter) await page.keyPress('Enter');
        }
        return snapshots ? page.snapshot() : undefined;
      }, { steps: steps.map(s => ({ ...s, selector: selector(s) })), snapshots: variant !== 'idle' }, { page });
      if (variant !== 'idle') return listed(after);
      await waitForQuietNetwork(); return listed(await page.snapshot());
    },
    async stop() { await stagehand.close(); await browser.close(); },
  };
}

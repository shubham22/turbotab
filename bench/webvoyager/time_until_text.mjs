// Opens live pages with every compared tool and measures the time until the text that an agent needed is in the tool's answer.
// node time_until_text.mjs OUT_FILE [ROUNDS]. The three tools run side by side on different pages and swap, so they share the network evenly.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { COMPARED_BROWSER_TOOLS } from './compared_browser_tools.mjs';

const TEXT_WAIT_LIMIT_MS = 15000;
const [outFile, rounds = '3'] = process.argv.slice(2), pages = JSON.parse(readFileSync(new URL('live_page_texts.json', import.meta.url)));
const comparable = text => text.normalize('NFKC').replace(/[’‘"“”]/g, "'").replace(/\s+/g, ' ').toLowerCase();

// The same comparison inside the page. `linesWith` gives the lines of the page that contain a text, `hasAll` whether all texts are there.
const COMPARABLE_IN_PAGE = `(s => s.normalize('NFKC').replace(/[’‘"“”]/g, "'").replace(/\\s+/g, ' ').toLowerCase())`;
const linesWith = texts => `(document.body?.innerText ?? '').split('\\n').filter(l => ${JSON.stringify(texts.map(comparable))}.some(w => ${COMPARABLE_IN_PAGE}(l).includes(w))).slice(0, 200).join('\\n')`;
const hasAll = texts => `(t => ${JSON.stringify(texts.map(comparable))}.every(w => t.includes(w)))(${COMPARABLE_IN_PAGE}(document.body?.innerText ?? ''))`;

// How an agent that knows what it is looking for would open a page and read it with each tool. `open` answers as soon as the tool thinks it
// is done. `again` looks once more, and polls inside the page where the tool lets the agent run code. `pageText` keeps only what comes from
// the page, because TurboTab and Playwright MCP also repeat the request, which contains the texts.
const PAGE_READERS = {
  'turbotab': {
    open: ({ url, texts }) => [['open', { url, find: texts.join(' | ') }]],
    again: texts => [['look', { find: texts.join(' | '), all: true }]],
    pageText: answer => (answer.match(/<page \w+>\n([^]*)\n<\/page/)?.[1] ?? '').replace(/^[^\n]*\nhttps?:[^\n]*\n\n/, ''), // Without title and address.
  },
  'browser-use': {
    open: ({ url, texts }) => [['browser_exec', { code: `goto_url(${JSON.stringify(url)}); wait_for_load()\nprint(js(${JSON.stringify(`return ${linesWith(texts)}`)}))` }]],
    again: texts => [['browser_exec', { code: `import time\nend = time.time() + ${TEXT_WAIT_LIMIT_MS / 1000}\nwhile not js(${JSON.stringify(`return ${hasAll(texts)}`)}) and time.time() < end: time.sleep(0.05)\nprint(js(${JSON.stringify(`return ${linesWith(texts)}`)}))` }]],
    pageText: answer => answer,
  },
  'playwright-mcp': {
    open: ({ url, texts }) => [['browser_navigate', { url }], ['browser_evaluate', { function: `() => ${linesWith(texts)}` }]],
    again: texts => [['browser_evaluate', { function: `async () => { const end = Date.now() + ${TEXT_WAIT_LIMIT_MS}; while (!${hasAll(texts)} && Date.now() < end) await new Promise(r => setTimeout(r, 50)); return ${linesWith(texts)}; }` }]],
    pageText: answer => { const result = answer.match(/### Result\n(".*")(?:\n|$)/)?.[1]; return result ? JSON.parse(result) : ''; },
  },
};

/** Sends the calls one after the other and returns the texts that none of the answers contains. */
async function missingAfter(client, reader, calls, texts) {
  let read = ''; for (const [name, input] of calls) read += '\n' + (name === 'browser_navigate' ? (await client.callWithPictures(name, input, 60000), '') : reader.pageText((await client.callWithPictures(name, input, 60000)).text));
  return texts.filter(text => !comparable(read).includes(comparable(text)));
}

async function measurePage(client, tool, page) {
  const reader = PAGE_READERS[tool], start = performance.now(), elapsed = () => Math.round(performance.now() - start);
  let missing = await missingAfter(client, reader, reader.open(page), page.texts); const firstMs = elapsed(), rightAtOnce = !missing.length;
  while (missing.length && elapsed() < TEXT_WAIT_LIMIT_MS) missing = await missingAfter(client, reader, reader.again(missing), missing);
  return { tool, url: page.url, firstMs, rightAtOnce, textMs: missing.length ? null : elapsed(), ...missing.length && { missing } };
}

/** A tool may only pass with text that is on the page, and has to pass with text that is. */
async function checkMeasurement(client, tool) {
  const url = 'https://example.com/', reader = PAGE_READERS[tool], texts = ['Learn more', 'Purple giraffe invoice'];
  const missing = await missingAfter(client, reader, reader.open({ url, texts }), texts);
  if (missing.join() !== texts[1]) throw new Error(`Live page check failed for ${tool}, which should miss only the text that is not on the page and misses: ${missing}`);
}

const tools = Object.keys(PAGE_READERS), measurements = [];
for (let round = 1; round <= +rounds; round++) for (let turn = 0; turn < tools.length; turn++) {
  await Promise.all(tools.map(async (_, lane) => {
    const tool = tools[(lane + turn) % tools.length], folder = mkdtempSync(join(tmpdir(), 'live-pages-')), client = await COMPARED_BROWSER_TOOLS[tool].start(folder);
    try {
      await client.callWithPictures(...COMPARED_BROWSER_TOOLS[tool].open('https://example.com/'), 60000); await checkMeasurement(client, tool);
      const share = pages.filter((_, i) => i % tools.length === lane).map(p => [Math.random(), p]).sort((a, b) => a[0] - b[0]);
      for (const [, page] of share) measurements.push({ round, ...await measurePage(client, tool, page) });
    } finally { await client.stop(); rmSync(folder, { recursive: true, force: true }); }
  }));
  console.log(`round ${round}, turn ${turn + 1} done, ${measurements.length} pages`);
}
measurements.sort((a, b) => a.url.localeCompare(b.url) || a.tool.localeCompare(b.tool) || a.round - b.round);
writeFileSync(outFile, '[\n' + measurements.map(m => ' ' + JSON.stringify(m)).join(',\n') + '\n]\n');
for (const tool of tools) {
  const own = measurements.filter(m => m.tool === tool), median = list => list.sort((a, b) => a - b)[list.length >> 1];
  const perPage = pages.map(page => median(own.filter(m => m.url === page.url).map(m => m.textMs ?? Infinity)));
  console.log(`${tool}: median page ${median([...perPage])} ms, all pages ${Math.round(perPage.reduce((a, b) => a + b, 0) / 1000)} s, first answer right ${own.filter(m => m.rightAtOnce).length} of ${own.length}, never right ${own.filter(m => m.textMs === null).length}`);
}
process.exit();

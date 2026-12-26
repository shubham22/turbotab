// Prints the two published tables for the live websites from the file of measure_live_websites.mjs.
// Usage: node summarize_live_websites.mjs MEASUREMENTS_FILE
import { readFileSync } from 'node:fs';
import { BENCHMARK_TOOLS } from '../benchmark_tools.mjs';
import { LOST_STEPS_AFTER_MS, PAUSE_AFTER_RELOAD_MS } from './live_website_tasks.mjs';

const { measurements } = JSON.parse(readFileSync(process.argv[2], 'utf8')), sites = [...new Set(measurements.map(m => m.site))];
const median = list => { const s = [...list].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const runsOf = (tool, site) => measurements.filter(m => m.tool === tool && (!site || m.site === site));
/** The published time of a run, without the waits before and after our script loaded the page again. */
const publishedMs = m => m.ms - m.reloads * (LOST_STEPS_AFTER_MS + PAUSE_AFTER_RELOAD_MS);
const medianMs = (tool, site) => median(runsOf(tool, site).map(publishedMs));
const wrong = measurements.filter(m => !m.right); if (wrong.length) throw new Error(`Live website runs without a result: ${wrong.map(m => m.tool + ' on ' + m.site).join(', ')}`);

const tools = Object.keys(BENCHMARK_TOOLS).filter(t => runsOf(t).length).map(tool => ({
  tool, name: BENCHMARK_TOOLS[tool].label.replace(', quiet network', ', waits for a quiet network'), runs: runsOf(tool).length,
  complete: runsOf(tool).filter(m => !m.secondLooks).length, seconds: sites.reduce((sum, site) => sum + medianMs(tool, site), 0) / 1000, reloads: runsOf(tool).reduce((sum, m) => sum + m.reloads, 0),
})).sort((a, b) => b.complete - a.complete || a.seconds - b.seconds);

console.log(`| Tool | No second look needed | Time for all ${sites.length} tasks |\n|---|---|---|`);
for (const t of tools) console.log(`| ${t.name} | ${t.complete} of ${t.runs} runs | ${Math.round(t.seconds)} s |`);
console.log(`\n| Website | ${tools.map(t => t.name.replace(/ \d+(\.\d+)+/, '').replace('waits for a quiet', 'quiet').replace(' (Browserbase)', '')).join(' | ')} |\n|---|${tools.map(() => '---|').join('')}`);
for (const site of [...sites].sort((a, b) => a.localeCompare(b))) {
  const cell = ({ tool }) => { const late = runsOf(tool, site).filter(m => m.secondLooks).length; return (medianMs(tool, site) / 1000).toFixed(1) + (late ? ` (${late})` : ''); };
  console.log(`| ${site} | ${tools.map(cell).join(' | ')} |`);
}
for (const t of tools) if (t.reloads) console.log(`\n${t.name}: the page was loaded again in ${t.reloads} runs.`);

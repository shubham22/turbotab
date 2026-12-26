// Prints the median and P95 of result files as Markdown tables and writes results/summary.json for the README.
// Usage: node summarize_results.mjs results/tasks.json results/cold.json results/table.json results/rows.json
import { lstatSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { BENCHMARK_TOOLS } from './benchmark_tools.mjs';

/** The middle value, or the mean of the two middle values when their number is even. */
const median = numbers => { const s = [...numbers].sort((a, b) => a - b), half = s.length >> 1; return !s.length ? null : s.length % 2 ? s[half] : (s[half - 1] + s[half]) / 2; };
/** The value below which a share `q` of the numbers fall, by the nearest-rank method. */
const quantile = (numbers, q) => { const s = [...numbers].sort((a, b) => a - b); return s.length ? s[Math.max(0, Math.ceil(q * s.length) - 1)] : null; };
const shown = v => v == null ? 'none' : v < 10 ? v.toFixed(1) : Math.round(v).toLocaleString('en');
// A link counts as a link, so one Python interpreter with three names is not counted three times.
const folderBytes = path => { const s = lstatSync(path, { throwIfNoEntry: false }); return !s ? 0 : s.isDirectory() ? readdirSync(path).reduce((n, f) => n + folderBytes(path + '/' + f), 0) : s.size; };

const summary = { runs: {}, tools: {} };
for (const [tool, { label, install }] of Object.entries(BENCHMARK_TOOLS)) summary.tools[tool] = { label, installMb: install.reduce((n, p) => n + folderBytes(fileURLToPath(new URL(p, import.meta.url))), 0) / 1e6 };

for (const file of process.argv.slice(2)) {
  const { samples, ...run } = JSON.parse(readFileSync(file));
  summary.runs[run.mode] = run;
  console.log(`\n${file} ${run.browser}, ${run.began}, frames ${run.framesBefore}/${run.framesAfter}, load ${run.loadBefore.toFixed(1)}/${run.loadAfter.toFixed(1)}`);
  for (const task of ['cold', 'cart', 'search', 'checkout', 'table', 'rows']) {
    if (!samples.some(s => s.task === task) || (task === 'cold' && run.mode !== 'cold')) continue;
    for (const tool of Object.keys(BENCHMARK_TOOLS)) {
      const all = samples.filter(s => s.tool === tool && s.task === task), of = key => all.map(s => s[key]).filter(v => v != null);
      if (all.length) summary.tools[tool][task] = {
        runs: all.length, failed: all.filter(s => s.correctMs == null).length, medianMs: median(of('correctMs')), p95Ms: quantile(of('correctMs'), 0.95),
        rightFirstTime: all.filter(s => s.rightFirstTime).length, calls: median(of('calls')), answerBytes: median(of('answerBytes')),
        lookMs: median(of('lookMs')), lookBytes: median(of('lookBytes')), openMs: median(of('openMs')),
      };
    }
    console.log(`\n### ${task}\n\n| Tool | Runs | Right answer, median ms | P95 ms | Right first time | Failed | Calls | Answer bytes | Page read ms | Page read bytes | Open ms |\n|---|---|---|---|---|---|---|---|---|---|---|`);
    const rows = Object.values(summary.tools).filter(t => t[task]).sort((a, b) => (a[task].medianMs ?? 1e9) - (b[task].medianMs ?? 1e9));
    for (const { label, [task]: r } of rows) console.log(`| ${label} | ${r.runs} | ${shown(r.medianMs)} | ${shown(r.p95Ms)} | ${r.rightFirstTime} | ${r.failed} | ${r.calls ?? ''} | ${shown(r.answerBytes)} | ${shown(r.lookMs)} | ${shown(r.lookBytes)} | ${shown(r.openMs)} |`);
  }
  for (const tool of Object.keys(BENCHMARK_TOOLS)) {
    const totals = samples.filter(s => s.tool === tool && s.task === 'memory').map(s => s.processes.reduce((n, p) => n + p.mb, 0));
    if (totals.length && run.mode === 'tasks') summary.tools[tool].memoryMb = median(totals);
  }
}
console.log('\n### size\n\n| Tool | Memory without the browser, MB | Installed, MB |\n|---|---|---|');
for (const t of Object.values(summary.tools)) console.log(`| ${t.label} | ${shown(t.memoryMb)} | ${shown(t.installMb)} |`);
writeFileSync(new URL('results/summary.json', import.meta.url), JSON.stringify(summary, null, 1));

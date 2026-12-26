// Runs the benchmark. Usage: node run_benchmark.mjs tasks|cold|table|rows [--rounds N] [--repeat N] [--tools a,b] [--out NAME]
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { BENCHMARK_TOOLS, BENCH_BROWSER, processIdsOfHome, startToolHost } from './benchmark_tools.mjs';
import { BENCHMARK_TASKS, countCompleteRows } from './benchmark_tasks.mjs';
import { keepDisplayAwake, measureFrameRate } from './display_awake_check.mjs';
import { startFixtureServer } from './fixture_server.mjs';

const CORRECT_ANSWER_LIMIT_MS = 5000;
const { values, positionals: [mode = 'tasks'] } = parseArgs({ allowPositionals: true, options: { rounds: { type: 'string' }, repeat: { type: 'string' }, tools: { type: 'string' }, out: { type: 'string' } } });
const rounds = +(values.rounds ?? { tasks: 4, cold: 40, table: 5, rows: 5 }[mode]), repeat = +(values.repeat ?? { tasks: 5, cold: 0, table: 1, rows: 1 }[mode]);
// Browser Use 0.13 cannot send a page of this size whole.
const tools = values.tools?.split(',') ?? Object.keys(BENCHMARK_TOOLS).filter(t => mode !== 'rows' || t !== 'browser-use-classic'), tasks = mode === 'table' ? ['table'] : ['cart', 'search', 'checkout'];
const server = await startFixtureServer(), base = `http://127.0.0.1:${server.port}`, samples = [];
const shuffled = list => list.map(v => [Math.random(), v]).sort((a, b) => a[0] - b[0]).map(p => p[1]);
const bytes = text => Buffer.byteLength(text);

/** Memory of a tool without its browser. Counts descendants of the host and processes started with its `home`. */
function toolMemoryMb(tool, host) {
  const rows = execFileSync('ps', ['-axo', 'pid=,ppid=,rss=,comm=']).toString().split('\n').map(l => l.trim().match(/^(\d+)\s+(\d+)\s+(\d+)\s+(.*)$/)).filter(Boolean).map(m => ({ pid: +m[1], parent: +m[2], mb: +m[3] / 1024, program: m[4] }));
  const ours = new Set(processIdsOfHome(host.home));
  ours.add(host.child.pid);
  for (let size = 0; size !== ours.size;) { size = ours.size; for (const r of rows) if (ours.has(r.parent)) ours.add(r.pid); }
  // Tools that run inside the host process are charged for it. The others only use it as their client.
  if (!BENCHMARK_TOOLS[tool].inHostProcess) ours.delete(host.child.pid);
  return rows.filter(r => ours.has(r.pid) && !/Google Chrome|Chromium|chrome-headless-shell|\bps$/.test(r.program)).map(r => ({ program: r.program.split('/').pop(), mb: r.mb }));
}

/** Performs a task, then looks again until the answer is right. */
async function measureTask(host, tool, name) {
  const task = BENCHMARK_TASKS[name];
  Object.assign(server.state, { cart: 0, orders: [] });
  const open = await host.send({ op: 'open', url: base + task.page });
  const look = await host.send({ op: 'observe' });
  const act = await host.send({ op: 'act', steps: task.steps });
  const sample = { tool, task: name, openMs: open.ms, lookMs: look.ms, lookBytes: bytes(look.text), actMs: act.ms, calls: act.calls, answerBytes: bytes(act.text), rightFirstTime: false, error: open.error ?? look.error ?? act.error };
  const started = performance.now(); let answer = act, total = act.ms, extraLooks = 0;
  while (!sample.error && !task.isDone(answer.text, server.state) && performance.now() - started < CORRECT_ANSWER_LIMIT_MS) {
    answer = await host.send({ op: 'observe' }); total += answer.ms; extraLooks++; sample.error = answer.error;
  }
  const right = !sample.error && task.isDone(answer.text, server.state);
  return { ...sample, extraLooks, rightFirstTime: right && !extraLooks, right, correctMs: right ? total : null };
}

/** Reads the table of 5,000 rows whole. The time counts only when the answer holds every row. */
async function measureAllRows(host, tool) {
  const open = await host.send({ op: 'open', url: base + BENCHMARK_TASKS.table.page }), look = await host.send({ op: 'observe', whole: true }), rowsShown = countCompleteRows(look.text);
  return { tool, task: 'rows', openMs: open.ms, lookBytes: bytes(look.text), rowsShown, correctMs: rowsShown === 5000 ? look.ms : null, error: open.error ?? look.error };
}

const letDisplaySleep = keepDisplayAwake(); await new Promise(r => setTimeout(r, 1500));
const framesBefore = await measureFrameRate();
if (framesBefore < 30) { console.error(`The display is asleep: ${framesBefore} frames a second. Results would be wrong.`); process.exit(1); }
const began = new Date(), loadBefore = loadavg()[0];
for (let round = 0; round < rounds; round++) for (const tool of shuffled(tools)) {
  let host = startToolHost(tool, { showsWholePages: mode === 'rows' }); const start = await host.send({ op: 'start', url: base + '/shop.html' });
  samples.push({ tool, task: 'cold', correctMs: start.error || !start.text.includes('24 products') ? null : start.ms, answerBytes: bytes(start.text), error: start.error });
  if (mode === 'rows') samples.push(await measureAllRows(host, tool));
  else if (repeat) {
    const warmUp = async () => { if (mode === 'tasks') for (const t of tasks) await measureTask(host, tool, t); }; // Not recorded.
    await warmUp();
    for (let i = 0; i < repeat; i++) for (const t of shuffled(tasks)) {
      if (host.isFrozen()) { await host.stop(); host = startToolHost(tool); await host.send({ op: 'start', url: base + '/shop.html' }); await warmUp(); }
      samples.push(await measureTask(host, tool, t));
    }
    samples.push({ tool, task: 'memory', processes: toolMemoryMb(tool, host) });
  }
  await host.stop();
  console.log(`round ${round + 1}/${rounds} ${tool} ${samples.filter(s => s.tool === tool && s.error).length} errors`);
}
const framesAfter = await measureFrameRate(); letDisplaySleep(); server.close();
const out = new URL(`results/${values.out ?? mode}.json`, import.meta.url);
mkdirSync(new URL('results/', import.meta.url), { recursive: true });
writeFileSync(out, JSON.stringify({ mode, began, finished: new Date(), browser: execFileSync(BENCH_BROWSER, ['--version']).toString().trim(), node: process.version, rounds, repeat, framesBefore, framesAfter, loadBefore, loadAfter: loadavg()[0], samples }, null, 1));
console.log(`frames ${framesBefore} before, ${framesAfter} after. Wrote ${fileURLToPath(out)}`);
process.exit();

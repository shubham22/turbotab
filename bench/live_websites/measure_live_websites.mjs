// Performs the tasks of live_website_tasks.mjs with every tool and measures the time until the result is in the tool's answer.
// Usage: node measure_live_websites.mjs OUT_FILE [--rounds N] [--tools a,b] [--sites "RFC Editor,Wikipedia"]
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { setTimeout } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import { BENCHMARK_TOOLS, BENCH_BROWSER, startToolHost } from '../benchmark_tools.mjs';
import { LIVE_WEBSITE_TASKS, LOST_STEPS_AFTER_MS, PAUSE_AFTER_RELOAD_MS } from './live_website_tasks.mjs';

/** A run without the result after this time inside the tool has failed. */
const RESULT_LIMIT_MS = 20000;
const TOOLS_AT_ONCE = 3;
/** Pause before every second look, which counts. The turn of a model takes far longer. */
const PAUSE_BEFORE_LOOK_MS = 50;
const { values, positionals: [outFile] } = parseArgs({ allowPositionals: true, options: { rounds: { type: 'string', default: '5' }, tools: { type: 'string' }, sites: { type: 'string' } } });
// The old Browser Use is only in the local benchmark.
const tools = values.tools?.split(',') ?? Object.keys(BENCHMARK_TOOLS).filter(t => t !== 'browser-use-classic');
const tasks = LIVE_WEBSITE_TASKS.filter(t => !values.sites || values.sites.split(',').includes(t.site)), measurements = [];
const shuffled = list => list.map(v => [Math.random(), v]).sort((a, b) => a[0] - b[0]).map(p => p[1]);
const comparable = text => text.normalize('NFKC').replace(/[’‘]/g, "'").replace(/\s+/g, ' ').toLowerCase();
const startHost = async tool => { const host = startToolHost(tool, { showsWholePages: true }); await host.send({ op: 'start', url: 'https://example.com/' }); return host; };

/**
 * Opens the page and sends each group of steps as soon as the tool shows its controls. After the last group, looks again until the
 * result is there. `ms` is the time inside the tool. `secondLooks` counts the looks that no agent needs when the first answers are complete.
 */
async function measureLiveTask(host, tool, task) {
  const sample = { tool, site: task.site, ms: 0, secondLooks: 0, reloads: 0, calls: 0, right: false, errors: [] };
  const send = async message => { const answer = await host.send(message); sample.ms += answer.ms; sample.calls += answer.calls; if (answer.error) sample.errors.push(answer.error.slice(0, 200)); return answer; };
  const pause = async ms => { sample.ms += ms; await setTimeout(ms); };
  const lookAgain = async () => { sample.secondLooks++; await pause(PAUSE_BEFORE_LOOK_MS); return send({ op: 'observe', whole: true }); };
  const isResult = answer => !answer.error && comparable(answer.text).includes(comparable(task.result));
  const isLate = () => sample.ms > RESULT_LIMIT_MS;
  const performSteps = async () => {
    let answer;
    for (const steps of task.steps) {
      answer = await send({ op: 'act', steps });
      // The control is missing or not ready yet. An agent looks again and repeats the steps.
      while (answer.error && !isLate()) { await lookAgain(); answer = await send({ op: 'act', steps }); }
    }
    return answer;
  };
  const opened = await send({ op: 'open', url: task.url });
  if (isResult(opened)) throw new Error(`Live website task is done before its first step: ${task.site}`);
  let answer = await performSteps(); const actedAt = sample.ms;
  while (!isResult(answer) && !isLate()) {
    answer = await lookAgain();
    // The page has lost the steps, because they came before it was ready. An agent reloads it and starts over.
    if (!isResult(answer) && !sample.reloads && sample.ms > actedAt + LOST_STEPS_AFTER_MS) { sample.reloads++; await send({ op: 'open', url: task.url }); await pause(PAUSE_AFTER_RELOAD_MS); await send({ op: 'observe', whole: true }); answer = await performSteps(); }
  }
  return { ...sample, ms: Math.round(sample.ms), right: isResult(answer) };
}

const began = new Date();
for (let round = 1; round <= +values.rounds; round++) {
  const waiting = shuffled(tools);
  await Promise.all(Array.from({ length: TOOLS_AT_ONCE }, async () => {
    for (let tool; tool = waiting.shift();) {
      let host = await startHost(tool);
      for (const task of shuffled(tasks)) {
        measurements.push({ round, ...await measureLiveTask(host, tool, task) });
        if (host.isFrozen()) { await host.stop(); host = await startHost(tool); }
      }
      await host.stop();
    }
  }));
  console.log(`round ${round} of ${values.rounds} done, ${measurements.length} runs`);
}
measurements.sort((a, b) => a.site.localeCompare(b.site) || a.tool.localeCompare(b.tool) || a.round - b.round);
writeFileSync(outFile, `{"began":${JSON.stringify(began)},"finished":${JSON.stringify(new Date())},"browser":${JSON.stringify(execFileSync(BENCH_BROWSER, ['--version']).toString().trim())},"measurements":[\n` + measurements.map(m => ' ' + JSON.stringify(m)).join(',\n') + '\n]}\n');
process.exit();

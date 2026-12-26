// Downloads the text of the sampled WebVoyager tasks and splits them into folders of five, one folder per tool and group.
// node build_sampled_tasks.mjs "first half"|"second half"|"unseen tasks" RUN_FOLDER
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { COMPARED_BROWSER_TOOLS } from './compared_browser_tools.mjs';

// Magnitude's version of the benchmark leaves out tasks that no longer work and rewords those with old dates.
const REWORDED_TASKS = 'https://raw.githubusercontent.com/magnitudedev/webvoyager/cb0584e9bce618936e7571e143b4731e4975f198/data/patchedTasks.jsonl';
const TASKS_PER_AGENT = 5;

const [sampleName, runFolder] = process.argv.slice(2), ids = JSON.parse(readFileSync(new URL('sampled_task_ids.json', import.meta.url)))[sampleName];
const response = await fetch(REWORDED_TASKS); if (!response.ok) throw new Error(`Download of the WebVoyager tasks failed with HTTP ${response.status}`);
const byId = new Map((await response.text()).split('\n').filter(Boolean).map(line => JSON.parse(line)).map(task => [task.id, task]));
const tasks = ids.map(id => {
  const task = byId.get(id), hasTravelDates = /^(Booking|Google Flights)$/.test(task.web_name);
  return { id: id.replaceAll(' ', '_'), goal: hasTravelDates ? task.ques.replace(/\b202[56]\b/g, year => Number(year) + 1) : task.ques, url: task.web };
});
const groups = Math.ceil(tasks.length / TASKS_PER_AGENT);
for (const tool of Object.keys(COMPARED_BROWSER_TOOLS)) for (let g = 0; g < groups; g++) {
  const folder = join(runFolder, `${tool}-${g + 1}`); mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, 'tasks.json'), JSON.stringify(tasks.filter((_, i) => i % groups === g), null, 1));
}
console.log(`${tasks.length} tasks in ${groups} groups for each tool`);

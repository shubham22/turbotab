// Gives one agent one browser tool through a shell command, hands out WebVoyager tasks one by one and records every call.
// node agent_browser_session.mjs TOOL FOLDER, where FOLDER/tasks.json lists the tasks. The agent runs FOLDER/browser.
import { createServer } from 'node:net';
import { appendFileSync, chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { COMPARED_BROWSER_TOOLS } from './compared_browser_tools.mjs';

const CALLS_PER_TASK = 40;
const [toolName, folderArgument] = process.argv.slice(2), folder = resolve(folderArgument), kind = COMPARED_BROWSER_TOOLS[toolName];
const tasks = JSON.parse(readFileSync(join(folder, 'tasks.json'))), pictures = join(folder, 'pictures'); mkdirSync(pictures, { recursive: true });
let tool = null, index = -1, now = null, shownPictures = 0;

const savePicture = (name, base64) => { const file = join(pictures, name); writeFileSync(file, Buffer.from(base64, 'base64')); return file; };
const saveResult = () => {
  if (!now) return;
  const sum = key => now.calls.reduce((total, call) => total + call[key], 0);
  // taskMs is the full time with the model, from the moment the agent sees the goal until it sends its answer.
  const { goalShownAt, ...task } = now;
  appendFileSync(join(folder, 'results.jsonl'), JSON.stringify({ ...task, taskMs: Date.now() - goalShownAt, calls: now.calls.length, toolMs: sum('ms'), textBytes: sum('bytes') }) + '\n'); now = null;
};
// Every call is followed by a screenshot for the judge. The agent does not see it, and it is not part of the measured time.
const callAndRecord = async (name, input) => {
  const started = performance.now(), answer = await tool.callWithPictures(name, input), ms = Math.round(performance.now() - started);
  const files = answer.pictures.map(p => savePicture(`${String(++shownPictures).padStart(4, '0')}.png`, p));
  const call = { task: now.id, name, input, ms, bytes: Buffer.byteLength(answer.text), failed: answer.failed }; now.calls.push(call);
  const seen = await tool.callWithPictures(...kind.picture); if (seen.pictures[0]) savePicture(`${now.id}-${String(now.calls.length).padStart(2, '0')}.png`, seen.pictures[0]);
  appendFileSync(join(folder, 'calls.jsonl'), JSON.stringify({ ...call, answer: answer.text.slice(0, 20000) }) + '\n');
  return answer.text + files.map(f => `\n[Picture saved. See it with the Read tool: ${f}]`).join('');
};
const startNextTask = async () => {
  await tool?.stop(); tool = null;
  if (++index >= tasks.length) return 'All tasks are done. Stop here.';
  const task = tasks[index]; now = { tool: toolName, id: task.id, goal: task.goal, answer: null, calls: [] };
  tool = await kind.start(folder);
  const firstAnswer = await callAndRecord(...kind.open(task.url)); now.goalShownAt = Date.now();
  return `Task ${index + 1} of ${tasks.length}\nGoal: ${task.goal}\nThe page is open already. The tool answered:\n${firstAnswer}`;
};
const describeTools = async () => {
  tool ??= await kind.start(folder);
  return (tool.instructions && `# Instructions of the tool\n${tool.instructions}\n\n`) + (await tool.listTools()).map(t => `## ${t.name}\n${t.description}\nInput: ${JSON.stringify(t.inputSchema.properties ?? {})}${t.inputSchema.required?.length ? ' required: ' + t.inputSchema.required.join(', ') : ''}`).join('\n\n');
};
const runCommand = async (name, input) => {
  if (name === 'tools') return describeTools();
  if (name === 'next') return now ? 'Save an answer for the open task first. Run: answer' : startNextTask();
  if (!now) return 'No task is open. Run: next';
  if (name === 'answer') {
    if (typeof input.text !== 'string' || !input.text.trim()) return 'Nothing was saved. Give the answer as {"text":"..."}';
    now.answer = input.text; saveResult(); return 'Answer saved. Run: next';
  }
  if (!(await tool.listTools()).some(t => t.name === name)) return `There is no tool named ${name}.`;
  if (now.calls.length > CALLS_PER_TASK) return 'The limit of calls for this task is reached. Give your best answer now with: answer';
  return callAndRecord(name, input);
};

const socketFolder = mkdtempSync(join(tmpdir(), 'wv-')), socket = join(socketFolder, 's');
let last = Promise.resolve();
const server = createServer({ allowHalfOpen: true }, async connection => {
  connection.on('error', () => {}); let body = ''; for await (const part of connection) body += part;
  const { name, input } = JSON.parse(body);
  last = last.then(() => runCommand(name, input)).catch(e => 'Runner error: ' + e.message).then(text => { connection.end(text + '\n'); });
}).listen(socket, () => {
  const command = join(folder, 'browser');
  writeFileSync(command, `#!/bin/sh\nexec "${process.execPath}" "${fileURLToPath(new URL('browser_command.mjs', import.meta.url))}" "${socket}" "$@"\n`); chmodSync(command, 0o755);
  writeFileSync(join(folder, 'pid'), String(process.pid)); console.log('ready', command);
});
process.on('SIGTERM', async () => { saveResult(); await tool?.stop(); server.close(); rmSync(socketFolder, { recursive: true, force: true }); process.exit(0); });

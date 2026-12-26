// Copies every answer and its last screenshots into numbered folders that do not say which browser tool made them.
// node build_blind_judging.mjs RUN_FOLDER OUT_FOLDER. The key that maps numbers to tools is written next to OUT_FOLDER.
import { copyFileSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const SCREENSHOTS_FOR_JUDGE = 15; // as in WebVoyager's run_eval.sh
const [runFolder, outFolder] = process.argv.slice(2), cases = [];
for (const session of readdirSync(runFolder, { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name)) {
  const folder = `${runFolder}/${session}`, screenshots = readdirSync(folder + '/pictures').sort();
  for (const line of readFileSync(folder + '/results.jsonl', 'utf8').split('\n').filter(Boolean)) {
    const { id, goal, answer } = JSON.parse(line);
    cases.push({ tool: session.replace(/-\d+$/, ''), id, goal, answer, screenshots: screenshots.filter(f => f.startsWith(id + '-')).slice(-SCREENSHOTS_FOR_JUDGE).map(f => `${folder}/pictures/${f}`) });
  }
}
const mixedOrder = c => createHash('sha1').update(c.tool + c.id).digest('hex');
cases.sort((a, b) => mixedOrder(a) < mixedOrder(b) ? -1 : 1);
const key = cases.map((c, i) => {
  const number = String(i + 1).padStart(2, '0'), folder = `${outFolder}/${number}`; mkdirSync(folder, { recursive: true });
  writeFileSync(folder + '/case.txt', `TASK: ${c.goal}\n\nResult Response: ${c.answer ?? '(no answer)'}\n\n${c.screenshots.length} screenshots at the end, oldest first\n`);
  c.screenshots.forEach((file, k) => copyFileSync(file, `${folder}/${String(k + 1).padStart(2, '0')}.png`));
  return { case: number, tool: c.tool, id: c.id };
});
writeFileSync(outFolder + '-key.json', JSON.stringify(key, null, 1)); console.log(cases.length, 'cases');

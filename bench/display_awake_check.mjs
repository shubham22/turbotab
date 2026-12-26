// Chrome draws no animation frames while the display sleeps, and tools that wait for one then stall for
// seconds. The benchmark keeps the display awake and refuses to run when frames do not arrive.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { BENCH_BROWSER } from './benchmark_tools.mjs';

/** Keeps a Mac's display awake until the returned function is called. */
export function keepDisplayAwake() {
  if (process.platform !== 'darwin') return () => {};
  const child = spawn('caffeinate', ['-d', '-u', '-t', '3600'], { stdio: 'ignore' });
  process.on('exit', () => child.kill());
  return () => child.kill();
}

/** Animation frames per second in a headless page of the benchmark browser. */
export async function measureFrameRate() {
  const profile = mkdtempSync('/tmp/vb-frames-');
  const chrome = spawn(BENCH_BROWSER, ['--headless', '--no-first-run', '--use-mock-keychain', '--remote-debugging-pipe', '--user-data-dir=' + profile], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
  let buffer = '', next = 1; const waiting = new Map();
  chrome.stdio[4].on('data', d => {
    buffer += d;
    for (let i; (i = buffer.indexOf('\0')) >= 0; buffer = buffer.slice(i + 1)) { const m = JSON.parse(buffer.slice(0, i)); waiting.get(m.id)?.(m.result); }
  });
  const send = (method, params, sessionId) => new Promise(r => { waiting.set(next, r); chrome.stdio[3].write(JSON.stringify({ id: next++, method, params, sessionId }) + '\0'); });
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  const expression = 'new Promise(r => { let n = 0; const f = () => { n++; requestAnimationFrame(f); }; f(); setTimeout(() => r(n - 1), 1000); })';
  const { result } = await send('Runtime.evaluate', { expression, awaitPromise: true }, sessionId);
  await new Promise(r => { chrome.on('exit', r); chrome.kill(); });
  rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
  return result.value;
}

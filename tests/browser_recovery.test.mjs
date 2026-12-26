// What happens when Chrome dies, freezes, or gets stuck in a page. Run with tests/run.sh.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { startTurboTab, TURBOTAB } from '../bench/turbotab_client.mjs';

let server, site;
before(async () => {
  const pages = { '/fine': '<p>All fine</p>', '/loop': '<button onclick="for(;;);">Hang</button>' };
  server = createServer((req, res) => res.writeHead(200, { 'content-type': 'text/html' }).end(pages[req.url] ?? ''));
  await new Promise(r => server.listen(0, '127.0.0.1', r)); site = `http://127.0.0.1:${server.address().port}`;
});
after(() => { server.closeAllConnections(); server.close(); });

test('a wrong browser path is named in the error', () => {
  for (const [path, reason] of [['/no/such/chrome', /There is no browser at \/no\/such\/chrome/], ['/usr', /browser path \/usr is a folder/], ['/etc/hosts', /ended without answering. Check that its path leads to Chrome/], ['/usr/bin/true', /ended without answering/]]) {
    const run = spawnSync(TURBOTAB, ['look', '--browser', path, 'https://example.com'], { encoding: 'utf8' });
    assert.notEqual(run.status, 0); assert.match(run.stderr, reason);
  }
});

const childrenOf = pid => execFileSync('ps', ['-axo', 'pid=,ppid=']).toString().trim().split('\n').map(l => l.trim().split(/\s+/).map(Number)).filter(r => r[1] === pid).map(r => r[0]);
const chromeOf = turbotab => childrenOf(childrenOf(turbotab.child.pid)[0])[0];
const recoveryTest = (name, body) => test(name, async () => {
  const turbotab = startTurboTab(['--allow-private', '127.0.0.1']);
  try { assert.match((await turbotab.call('open', { url: site + '/fine' })).text, /All fine/); await body(turbotab); } finally { await turbotab.stop(); }
});

recoveryTest('a killed Chrome is replaced by the next call', async turbotab => {
  process.kill(chromeOf(turbotab), 'SIGKILL');
  const lost = await turbotab.call('look');
  assert.ok(lost.failed); assert.match(lost.text, /next call starts a new browser/);
  assert.match((await turbotab.call('open', { url: site + '/fine' })).text, /All fine/);
});

recoveryTest('a frozen Chrome is killed and replaced', async turbotab => {
  const frozen = chromeOf(turbotab); process.kill(frozen, 'SIGSTOP');
  const lost = await turbotab.call('look');
  assert.ok(lost.failed); assert.match(lost.text, /Chrome stopped answering/);
  assert.match((await turbotab.call('open', { url: site + '/fine' })).text, /All fine/);
  assert.throws(() => process.kill(frozen, 0), { code: 'ESRCH' });
});

recoveryTest('an endless loop in a page is stopped and the browser stays', async turbotab => {
  const chrome = chromeOf(turbotab);
  await turbotab.call('open', { url: site + '/loop' });
  const stuck = await turbotab.call('act', { steps: 'click "Hang"' });
  assert.ok(stuck.failed); assert.match(stuck.text, /TurboTab stopped its scripts[^]*Step 1 may already have had its effect/);
  assert.match((await turbotab.call('open', { url: site + '/fine' })).text, /All fine/);
  assert.equal(chromeOf(turbotab), chrome);
});

recoveryTest('a crashed page is named once and another page opens', async turbotab => {
  const family = [chromeOf(turbotab)]; for (const pid of family) family.push(...childrenOf(pid));
  for (const line of execFileSync('ps', ['-wwo', 'pid=,command=', '-p', family.join(',')]).toString().split('\n')) if (line.includes('--type=renderer')) process.kill(parseInt(line), 'SIGKILL');
  await new Promise(r => setTimeout(r, 300));
  const t = performance.now(), lost = await turbotab.call('look');
  assert.match(lost.text, /The page crashed/); assert.ok(performance.now() - t < 1000);
  const next = (await turbotab.call('open', { url: site + '/fine' })).text;
  assert.match(next, /All fine/); assert.doesNotMatch(next, /crashed/);
});

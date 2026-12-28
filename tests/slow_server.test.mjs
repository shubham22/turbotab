// A server may need longer than a script. TurboTab waits for it and says so when no answer comes.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runSingleCommand, sleep, startScriptedSite, withTurboTab } from './scripted_site.mjs';

let site; before(async () => {
  site = await startScriptedSite();
  site.pages['/search'] = '<!doctype html><form action="/slow"><button>Search</button></form>';
  site.pages['/later'] = '<!doctype html><button onclick="setTimeout(() => { location = `/late`; }, 200)">Search</button>';
  site.pages['/slow'] = async (req, res) => { await sleep(17000); res.writeHead(200, { 'content-type': 'text/html' }).end('<!doctype html><h1>Results</h1>'); };
  site.pages['/late'] = async (req, res) => { await sleep(17000); res.writeHead(200, { 'content-type': 'text/html' }).end('<!doctype html><h1>Please wait</h1><script>fetch(`/list`).then(r => r.text()).then(t => { document.querySelector(`h1`).textContent = t; })</script>'); };
  site.pages['/list'] = async (req, res) => { await sleep(1000); res.writeHead(200).end('Results'); };
  site.pages['/never'] = () => {};
  site.pages['/export'] = '<!doctype html><a href="/never" download>Export</a>';
  site.pages['/stuck'] = '<!doctype html><iframe src="/never"></iframe><button onclick="setTimeout(() => { while (true); }, 0)">Hang</button>';
  site.pages['/loop'] = '<!doctype html><h1>Before</h1><iframe src="/never"></iframe><script>while (true);</script>';
  site.pages['/slowlink'] = '<!doctype html><button onclick="setTimeout(() => { location = `/never`; }, 200)">Slow link</button> <button onclick="this.textContent=`Pressed`">Press</button>';
  site.pages['/again'] = async (req, res) => { await sleep(4000); res.writeHead(200, { 'content-type': 'text/html' }).end('<!doctype html><p>Checking</p><script>location.reload()</script>'); };
}); after(() => site.close());

test('slow servers', { concurrency: true, timeout: 70000 }, async t => {
  const each = (name, body) => t.test(name, { timeout: 60000 }, () => withTurboTab(['--allow-private', '127.0.0.1'], {}, body));
  await Promise.all([
    each('open waits for a page that takes 17 seconds', async turbotab => assert.match((await turbotab.call('open', { url: site.url + '/slow' })).text, /# Results/)),
    each('a click waits for the page it leads to', async turbotab => {
      await turbotab.call('open', { url: site.url + '/search' }); assert.match((await turbotab.call('act', { steps: 'click "Search"' })).text, /^Done\.[^]*# Results/);
    }),
    each('a page that starts loading after the click is not mistaken for one that keeps reloading', async turbotab => {
      await turbotab.call('open', { url: site.url + '/later' }); assert.match((await turbotab.call('act', { steps: 'click "Search"' })).text, /^Done\.[^]*# Results/);
    }),
    each('an endless loop is stopped although a frame is still loading', async turbotab => {
      await turbotab.call('open', { url: site.url + '/stuck' }); const start = performance.now(), stuck = await turbotab.call('act', { steps: 'click "Hang"' });
      assert.ok(stuck.failed); assert.match(stuck.text, /TurboTab stopped its scripts/); assert.ok(performance.now() - start < 25000); assert.match((await turbotab.call('look')).text, /Hang/);
    }),
    each('a page stuck in its own script is not mistaken for a slow server', async turbotab => {
      const start = performance.now(), stuck = await turbotab.call('open', { url: site.url + '/loop' }); assert.ok(stuck.failed); assert.match(stuck.text, /TurboTab stopped its scripts/); assert.ok(performance.now() - start < 45000);
      assert.match((await turbotab.call('open', { url: site.url + '/search' })).text, /button "Search"/);
    }),
    each('a model learns which steps ran before the server stopped answering', async turbotab => {
      await turbotab.call('open', { url: site.url + '/slowlink' }); const start = performance.now(), lost = await turbotab.call('act', { steps: 'click "Slow link"\nclick "Press"' });
      assert.ok(lost.failed); assert.ok(performance.now() - start < 50000); assert.match(lost.text, /has not answered within 40 seconds[^]*Step 1 of 2 was the last one that ran/); assert.match((await turbotab.call('look')).text, /button "Press"/);
    }),
    // At most 15 seconds, one more server answer, and the few answers that a last look waits for.
    each('a page that reloads itself from a slow server does not hold TurboTab forever', async turbotab => {
      const start = performance.now(); await turbotab.call('open', { url: site.url + '/again' }); assert.ok(performance.now() - start < 50000);
    }),
    each('a server that never answers is named and the page before stays', async turbotab => {
      await turbotab.call('open', { url: site.url + '/search' }); const lost = await turbotab.call('open', { url: site.url + '/never' }); assert.ok(lost.failed); assert.match(lost.text, /The server has not answered within 40 seconds/);
      const start = performance.now(); assert.match((await turbotab.call('look')).text, /button "Search"/); assert.ok(performance.now() - start < 3000);
      assert.match((await turbotab.call('act', { steps: `open ${site.url}/stuck` })).text, /Hang/);
    }),
    t.test('a single command whose file never arrives does not report success', { timeout: 60000 }, async () => {
      const folder = mkdtempSync(join(tmpdir(), 'turbotab-lost-file-'));
      try {
        const lost = await runSingleCommand(['run', site.url + '/export', '--allow-private', '127.0.0.1', '--downloads', folder], 'click "Export"');
        assert.equal(lost.code, 1, lost.out); assert.match(lost.out, /Still waiting for the site to send 1 file/); assert.match(lost.err, /A file did not arrive before this command ended/);
      } finally { rmSync(folder, { recursive: true, force: true }); }
    }),
  ]);
});

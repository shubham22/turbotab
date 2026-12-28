// Links that lead to other programs, such as a mail or meeting app. None of them starts, the agent hears where the link
// leads, and the page still feels the next click. A mail link would open the mail program of whoever tests a broken build,
// so most tests use phone links and a made-up kind. Only on Linux can a test put a program of its own in the way.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startTurboTab } from '../bench/turbotab_client.mjs';
import { runSingleCommand, sleep, startScriptedSite, turboTabsOwnWords, withTurboTab } from './scripted_site.mjs';

// Chrome's small headless shell starts no programs, and it does not say that a site sent a link on to one.
const isShell = /headless.shell/.test(process.env.TURBOTAB_BROWSER);
let site, turbotab;
before(async () => { site = await startScriptedSite(); site.pages['/go'] = (req, res) => res.writeHead(302, { location: 'tel:9' }).end(); turbotab = startTurboTab(['--allow-private', '127.0.0.1', '--allow-private', 'localhost']); });
after(async () => { await turbotab.stop(); site.close(); });
const open = async (html, path = '/app') => { site.pages[path] = `<h1>Launcher</h1>${html}<button onclick="this.textContent='Felt'">Press</button>`; return (await turbotab.call('open', { url: site.url + path })).text; };
const act = steps => turbotab.call('act', { steps });
const isTold = (text, address) => { assert.ok(text.includes(`blocked link "${address}"`), text); assert.match(turboTabsOwnWords(text), /another program.*TurboTab starts no other programs\./); };
const stillWorks = async name => assert.match((await act('click "Press"')).text, /Felt/, name + ' leaves a page that feels clicks');

test('no way to follow a link starts another program or keeps clicks from the page', async () => {
  site.pages['/part'] = '<a href="ttapp://part">Go</a>';
  const frame = to => `<button onclick="const f=document.createElement('iframe');f.src='${to}';document.body.append(f)">Go</button>`;
  const ways = {
    link: ['tel:1', '<a href="tel:1">Go</a>'], 'link of an unknown kind': ['ttapp://x', '<a href="ttapp://x">Go</a>'], 'link in capitals': ['tel:2', '<a href="TEL:2" target="_blank">Go</a>'], 'link to a new tab': ['ttapp://y', '<a href="ttapp://y" target="_blank">Go</a>'],
    script: ['ttapp://z', `<button onclick="location='ttapp://z'">Go</button>`], window: ['ttapp://w', `<button onclick="window.open('ttapp://w')">Go</button>`], frame: ['tel:3', frame('tel:3')], form: ['tel:4?', '<form action="tel:4"><button>Go</button></form>'],
    'form in a new tab': ['tel:5?', '<form action="tel:5" target="_blank"><button>Go</button></form>'], 'redirect in a new tab': ['tel:9', '<a href="/go" target="_blank">Go</a>'], download: ['tel:6', '<a href="tel:6" download>Go</a>'],
    'link in a frame': ['ttapp://part', '<iframe src="/part"></iframe>'], 'link in a frame of another site': ['ttapp://part', `<iframe src="${site.otherUrl}/part"></iframe>`],
  };
  if (isShell) delete ways['redirect in a new tab'];
  for (const [name, [address, html]] of Object.entries(ways)) {
    await open(html); const { text, failed } = await act('click "Go"');
    assert.equal(failed, false, name + text); isTold(text, address); assert.doesNotMatch(text, /tab 2/i, name); await stillWorks(name);
  }
});

test('a page that asks for an app while it loads stays usable', async () => {
  const opened = await open(`<script>setTimeout(()=>{location='ttapp://auto'},20)</script>`); isTold(opened + (await act('wait 100')).text, 'ttapp://auto'); await stillWorks('a script');
  isTold(await open('<iframe src="tg://resolve?domain=x" style="display:none"></iframe>'), 'tg://resolve?domain=x'); await stillWorks('a hidden frame');
  assert.equal((await act('wait 100')).text.includes('blocked link'), false, 'the agent hears of it once');
  const atOnce = await open(`<script>location='ttapp://once'</script>`); isTold(atOnce, 'ttapp://once'); assert.match(atOnce, /# Launcher/); assert.doesNotMatch(atOnce, /no new page/);
});

test('a tab that a page opens empty and then sends to an app closes again', async () => {
  await open(`<button onclick="const w=window.open('');setTimeout(()=>{w.location='ttapp://late'},150)">Go</button>`);
  const { text } = await act('click "Go"'); isTold(text, 'ttapp://late'); assert.doesNotMatch(text, /tab 2/i); await stillWorks('the empty tab');
});

test('a link that the site sends on to another program leaves a page from which the agent can go back', { skip: isShell && 'this browser does not say so' }, async () => {
  await open('<a href="/go">Go</a>'); const { text } = await act('click "Go"'); isTold(text, 'tel:9'); assert.match((await act('back')).text, /Launcher/); await stillWorks('going back');
});

test('an address that the site sends on to a rarer kind of program is reported too', { skip: isShell && 'this browser does not say so' }, async () => {
  site.pages['/send'] = (req, res) => res.writeHead(302, { location: 'ttapp://sent/' }).end(); const hint = /If this page does not receive the pointer any more, open it again\./;
  const frame = `<button onclick="const f=document.createElement('iframe');f.src='/send';document.body.append(f)">Go</button>`, late = `<button onclick="const w=window.open('');setTimeout(()=>{w.location='/send'},150)">Go</button>`;
  for (const [name, html, isHeld] of [['the same tab', '<a href="/send">Go</a>', true], ['a frame', frame, true], ['a new tab', '<a href="/send" target="_blank">Go</a>', false], ['an empty tab', late, false]]) {
    await open(html); const { text } = await act('click "Go"'); isTold(text, 'ttapp://sent/'); assert.equal(hint.test(turboTabsOwnWords(text)), isHeld, name); assert.doesNotMatch(text, /tab 2/i, name);
    assert.match(await open(html), /# Launcher/, name); await stillWorks(name);
  }
});

test('an address that leads to another program is named in its own answer, also as the first one of a browser', { skip: isShell && 'this browser does not say so' }, async () => {
  site.pages['/send'] = (req, res) => res.writeHead(302, { location: 'ttapp://sent/' }).end(); site.pages['/plain'] = '<h1>Plain page</h1>'; site.pages['/first'] = '<h1>First page</h1>'; const options = ['--allow-private', '127.0.0.1'];
  const isRefused = (text, address) => { isTold(text, address); assert.match(turboTabsOwnWords(text), /The page could not be opened\. Its address leads to another program\./); };
  await Promise.all([['/go', 'tel:9'], ['/go', 'tel:9'], ['/send', 'ttapp://sent/'], ['/send', 'ttapp://sent/']].map(([path, address]) => withTurboTab(options, {}, async v => {
    for (let turn = 0; turn < 3; turn++) {
      const refused = await v.call('open', { url: site.url + path }); assert.ok(refused.failed); isRefused(refused.text, address);
      const { text } = await v.call('open', { url: site.url + '/plain' }); assert.match(text, /# Plain page/); assert.doesNotMatch(text, /another program|blocked link|still loading/);
    }
    const start = performance.now(), steps = await v.call('act', { steps: `open ${site.url + path}\nopen ${site.url}/part` }); isTold(steps.text, address); assert.match(steps.text, /leads to another program/); assert.ok(steps.failed); assert.ok(performance.now() - start < 4000);
    assert.match((await v.call('act', { steps: 'back' })).text, /# Plain page/);
  })));
  const [look, steps, back] = await Promise.all([runSingleCommand(['look', site.url + '/go', ...options]), runSingleCommand(['run', site.url + '/go', ...options], 'click "Go"'), runSingleCommand(['run', site.url + '/first', ...options], 'back')]);
  for (const { code, out } of [look, steps]) { assert.equal(code, 1); isRefused(out, 'tel:9'); } assert.match(steps.err, /No step was run, because the address could not be opened\./);
  assert.match(back.out, /There is no page to go back to/);
});

test('a link that a page or a frame follows by itself after the answer is reported by the next look', async () => {
  const later = to => `<script>setTimeout(()=>{location='${to}'},800)</script>`; site.pages['/part'] = '<p>Part</p>' + later('ttapp://part');
  for (const [html, address] of [[later('ttapp://self'), 'ttapp://self'], ['<iframe src="/part"></iframe>', 'ttapp://part'], [`<iframe src="${site.otherUrl}/part"></iframe>`, 'ttapp://part']]) {
    assert.doesNotMatch(await open(html), /blocked link/); await sleep(1000);
    isTold((await turbotab.call('look')).text, address); assert.doesNotMatch((await turbotab.call('look')).text, /blocked link/, 'the agent hears of it once');
  }
});

test('no program starts, and a page behind a question of the browser works once it is opened again', { skip: (process.platform !== 'linux' || isShell) && 'a test can stand in for other programs only on Linux' }, async () => {
  const folder = mkdtempSync(join(tmpdir(), 'turbotab-programs-')), started = join(folder, 'started'); writeFileSync(join(folder, 'xdg-open'), `#!/bin/sh\necho "$1" >> ${started}\n`, { mode: 0o755 });
  site.pages['/mail'] = (req, res) => res.writeHead(302, { location: 'mailto:a@shop.example' }).end(); const press = `<button onclick="this.textContent='Felt'">Press</button>`;
  try {
    await withTurboTab(['--allow-private', '127.0.0.1'], { PATH: `${folder}:${process.env.PATH}` }, async v => {
      for (const html of ['<a href="mailto:a@shop.example">Go</a>', '<a href="/mail" target="_blank">Go</a>', '<iframe src="mailto:a@shop.example"></iframe><button>Go</button>', '<iframe src="ttapp://frame"></iframe><button>Go</button>']) {
        site.pages['/start'] = html + press; await v.call('open', { url: site.url + '/start' }); await v.call('act', { steps: 'click "Go"' });
        site.pages['/start'] = press; await v.call('open', { url: site.url + '/start' }); assert.match((await v.call('act', { steps: 'click "Press"' })).text, /Felt/, html); assert.equal(existsSync(started), false, html);
      }
    });
  } finally { rmSync(folder, { recursive: true, force: true }); }
});

test('links that run a script or show a page of its own keep working', async () => {
  await open(`<a href="javascript:void(document.querySelector('h1').textContent='Ran')">Run</a> <button onclick="location=window.URL.createObjectURL(new Blob(['<h1>Made here</h1>'],{type:'text/html'}))">Show</button>`);
  const ran = (await act('click "Run"')).text; assert.match(ran, /Ran/); assert.doesNotMatch(ran, /another program/); assert.match((await act('click "Show"')).text, /Made here/);
});

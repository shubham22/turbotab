// Drives a real Chrome through TurboTab's MCP interface and checks what an agent would see.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { startFixtureServer } from '../bench/fixture_server.mjs';
import { startTurboTab, TURBOTAB } from '../bench/turbotab_client.mjs';
import { startScriptedSite } from './scripted_site.mjs';

let site, turbotab, base;
before(async () => { site = await startFixtureServer(); base = `http://127.0.0.1:${site.port}`; turbotab = startTurboTab(['--allow-private', '127.0.0.1', '--allow-private', 'localhost']); });
after(async () => { await turbotab.stop(); site.close(); });
const open = async path => { const r = await turbotab.call('open', { url: base + path }); assert.equal(r.failed, false, r.text); return r.text; };
const act = async steps => (await turbotab.call('act', { steps })).text;
const numberOf = (text, label) => +text.match(new RegExp(`\\[(\\d+) [a-z]+ "${label}"`))[1];

test('the protocol handshake tells the agent what TurboTab is for and lists the six tools', async () => {
  const init = await turbotab.request('initialize', { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 't', version: '1' } });
  assert.equal(init.result.protocolVersion, '2025-03-26');
  assert.match(init.result.instructions, /^Use TurboTab to open websites and PDFs, /);
  const { tools } = (await turbotab.request('tools/list')).result;
  assert.deepEqual(tools.map(t => t.name), ['open', 'act', 'look', 'read', 'shot', 'tabs']);
  assert.ok((await turbotab.request('nope')).error);
});

test('a debounced search answers with the final results', async () => {
  await open('/shop.html');
  const text = await act('type "Search" stove');
  assert.match(text, /2 products/); assert.doesNotMatch(text, /Searching/);
});

test('a click that saves to the server answers after the reply arrived', async () => {
  site.state.cart = 0; await open('/shop.html');
  assert.match(await act('click "Add Steel mug"'), /Cart has 1 items/);
  assert.equal(site.state.cart, 1);
});

test('a whole checkout runs in one call and the server gets every field', async () => {
  site.state.orders = []; await open('/checkout.html');
  const text = await act('type "Full name" Ada Lovelace\ntype "Email" ada@example.com\ntype "Street" 12 Analytical Way\ntype "City" London\nselect "Country" Canada\ntype "Delivery date" 2027-01-15\nclick "Express"\nclick "I accept the terms"\nclick "Place order"');
  assert.match(text, /Order 1001 placed for Ada Lovelace/);
  assert.deepEqual(site.state.orders, [{ name: 'Ada Lovelace', email: 'ada@example.com', street: '12 Analytical Way', city: 'London', country: 'Canada', date: '2027-01-15', ship: 'express', terms: 'on' }]);
});

test('typing replaces what the field had', async () => {
  await open('/checkout.html');
  await act('type "City" Paris\ntype "City" Lima');
  assert.match((await turbotab.call('look')).text, /"City" ="Lima"/);
});

test('a failed step stops the rest and names the reason', async () => {
  await open('/checkout.html');
  const text = await act('type "City" Oslo\nselect "Country" Atlantis\ntype "Street" never typed');
  assert.match(text, /Step 2 of 3 failed/); assert.match(text, /<page [^]*options: "Choose" "Canada" "France"[^]*<\/page/);
  const page = (await turbotab.call('look')).text; assert.match(page, /Oslo/); assert.doesNotMatch(page, /never typed/);
});

test('a failed step is marked as an error for MCP clients and for the shell', async () => {
  await open('/checkout.html');
  const marked = async steps => (await turbotab.call('act', { steps })).failed;
  assert.equal(await marked('type "City" Oslo\nselect "Country" Atlantis'), true); assert.equal(await marked('click "Nowhere"'), true);
  assert.equal(await marked('type "City" Lima'), false);
  const run = steps => new Promise(done => execFile(TURBOTAB, ['run', '--allow-private', '127.0.0.1', base + '/checkout.html'], (error, stdout) => done({ code: error ? error.code : 0, stdout })).stdin.end(steps));
  const [bad, good] = await Promise.all([run('click "Nowhere"\n'), run('type "City" Lima\n')]);
  assert.equal(bad.code, 1); assert.match(bad.stdout, /Step 1 of 1 failed/); assert.equal(good.code, 0); assert.match(good.stdout, /^Done\./);
});

test('shadow roots, clickable divs, same-site frames and cross-origin frames can be used', async () => {
  const page = await open('/hard.html');
  assert.match(await act('click "Shadow button"\nclick "Clickable div"'), /Shadow clicked[^]*Div clicked/);
  const far = page.slice(page.indexOf('== frame from localhost'));
  assert.match(await act(`type ${numberOf(far, 'Card number')} 4242\nclick ${numberOf(far, 'Pay in frame')}`), /Paid with 4242/);
  const near = page.slice(page.indexOf('== frame'), page.indexOf('== frame from'));
  assert.match(await act(`type ${numberOf(near, 'Card number')} 77\nclick ${numberOf(near, 'Pay in frame')}`), /Paid with 77/);
});

test('control numbers never repeat across frames', async () => {
  await open('/hard.html'); await act('click "Deep button"');
  const all = (await turbotab.call('look', { all: true })).text.match(/\[\d+ /g);
  assert.equal(new Set(all).size, all.length);
});

test('dialogs are answered and reported, with Cancel as the default', async () => {
  await open('/hard.html');
  assert.match(await act('click "Ask me"'), /TurboTab answered Cancel[^]*Cancelled/);
  assert.match(await act('dialogs accept\nclick "Ask me"'), /TurboTab answered OK[^]*Confirmed/);
  assert.match(await act('click "Ask me"'), /TurboTab answered Cancel/);
});

test('an animated dialog is readable at once and a covered control says what covers it', async () => {
  await open('/hard.html');
  assert.match(await act('click "Open dialog"'), /Really delete\?/);
  assert.match(await act('click "Ask me"'), /failed[^]*is covered by/);
  assert.match(await act('click "Yes, delete"'), /Deleted/);
});

test('a popup becomes the active tab and tabs can be switched and closed', async () => {
  await open('/hard.html');
  assert.match(await act('click "New tab"'), /opened tab \d+, which is now active[^]*Choosing a tent/);
  const tabs = (await turbotab.call('tabs')).text.split('\n').filter(l => /^[ *] \d/.test(l)); assert.equal(tabs.length, 2);
  const active = +tabs.find(l => l.startsWith('*')).slice(2).split(' ')[0];
  assert.match((await turbotab.call('tabs', { close: active })).text, /^\* \d+ "Hard page"/m);
});

test('a tab that a page opens empty and fills later is read in the same call', async () => {
  const site = await startScriptedSite();
  try {
    site.pages['/ready'] = '<h1>Your tickets</h1>'; site.pages['/slow'] = (req, res) => setTimeout(() => res.end('/ready'), 200);
    site.pages['/shop'] = `<button onclick="const w=window.open('');setTimeout(()=>{w.location='/ready'},300)">Timer</button> <button onclick="const w=window.open('');fetch('/slow').then(r=>r.text()).then(to=>{w.location=to})">Fetch</button> <button onclick="const w=window.open('');setTimeout(()=>{w.document.body.innerHTML='<h1>Written later</h1>'},300)">Write</button>`;
    for (const [name, seen] of [['Timer', /# Your tickets/], ['Fetch', /# Your tickets/], ['Write', /# Written later/]]) {
      await turbotab.call('open', { url: site.url + '/shop' }); const text = await act(`click "${name}"`); assert.match(text, /opened tab \d+, which is now active/); assert.match(text, seen, name);
    }
  } finally { site.close(); }
});

test('an empty tab is not waited for much longer than its timers can take when its page never stops them', async () => {
  const site = await startScriptedSite();
  try {
    site.pages['/ticker'] = `<button onclick="window.open('');const again=()=>setTimeout(again,100);again()">Go</button>`; const times = [];
    for (let turn = 0; turn < 3; turn++) { await turbotab.call('open', { url: site.url + '/ticker' }); const start = performance.now(); assert.match(await act('click "Go"'), /opened tab \d+/); times.push(performance.now() - start); }
    assert.ok(Math.min(...times) < 2200, `${times}`);
  } finally { site.close(); }
});

test('controls below the screen are scrolled to, and history works', async () => {
  await open('/hard.html');
  assert.match(await act('click "Deep button"'), /Deep clicked/);
  await open('/article.html');
  assert.match(await act('back'), /Hard page/); assert.match(await act('forward'), /Choosing a tent/);
  assert.match(await act('click "Shop"'), /24 products/);
});

test('a long page is read near the screen, searched whole, and read in parts', async () => {
  const near = await open('/table.html');
  assert.match(near, /1 \| Account 1000 \| Oslo/); assert.ok(near.length < 9000, `${near.length} bytes`); assert.match(near, /screens above and [\d.]+ below/);
  assert.match((await turbotab.call('look', { find: 'Account 5999' })).text, /5000 \| Account 5999/);
  const first = (await turbotab.call('read')).text, next = +first.match(/Continue with from (\d+)/)[1];
  assert.notEqual((await turbotab.call('read', { from: next })).text, first);
  assert.match(await act('click "Refresh totals"'), /Total 249325\.00/);
});

test('a picture is a JPEG', async () => {
  await open('/shop.html');
  assert.equal(Buffer.from((await turbotab.call('shot')).data, 'base64').subarray(0, 2).toString('hex'), 'ffd8');
});

test('unreadable steps and unknown pages are reported without breaking the session', async () => {
  await open('/shop.html');
  assert.match(await act('tap 3'), /No step was run/);
  assert.match(await act('click 99999'), /is not on this page/);
  assert.equal((await turbotab.call('open', { url: 'http://127.0.0.1:1/' })).failed, true);
  await open('/shop.html');
});

// Files that pages offer. TurboTab waits for each one and keeps it only in the folder that the command line names.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { attachment, hiddenFolders, runSingleCommand as run, savedNames, sleep, startDownloads, startScriptedSite, turboTabsOwnWords, wholeFiles, withTurboTab } from './scripted_site.mjs';

let site; const downloads = startDownloads('turbotab-downloads-'), { inbox, turbotab, act, newFolder, contentOf } = downloads;
before(async () => { site = await startScriptedSite(); });
after(async () => { await downloads.stop(); site.close(); });
const open = async (path, html = site.pages[path]) => { site.pages[path] = html; return turbotab.call('open', { url: site.url + path }); };
/** Sends `size` bytes in 10 parts over about a second, or cuts the connection in the middle. */
const slowFile = (name, size, { isCut = false } = {}) => (req, res) => {
  res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-disposition': `attachment; filename="${name}"`, 'content-length': size }); let part = 0;
  const timer = setInterval(() => { if (isCut && part === 3) { clearInterval(timer); return res.destroy(); } res.write(Buffer.alloc(size / 10, 97)); if (++part === 10) { clearInterval(timer); res.end(); } }, 100);
};

test('a file is saved whole however a page offers it, and the answer names it', async () => {
  site.pages['/rows.csv'] = attachment('rows.csv', 'a,b\n1,2\n'); site.pages['/plain.txt'] = (req, res) => res.writeHead(200, { 'content-type': 'text/plain' }).end('plain words');
  await open('/', `<a href="/rows.csv">Header</a> <a href="/plain.txt" download="named.txt">Attribute</a> <button onclick="save()">Script</button> <a href="/rows.csv" target="_blank">New tab</a> <button onclick="window.open('/rows.csv')">Window</button>
    <script>const save=()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['made here']));a.download='made.txt';a.click()}</script>`);
  for (const [name, file, content] of [['Header', 'rows.csv', 'a,b\n1,2\n'], ['Attribute', 'named.txt', 'plain words'], ['Script', 'made.txt', 'made here'], ['New tab', 'rows.csv', 'a,b\n1,2\n'], ['Window', 'rows.csv', 'a,b\n1,2\n']]) {
    const { text, failed } = await act(`click "${name}"`); assert.equal(failed, false, text); assert.ok(turboTabsOwnWords(text).includes(`TurboTab saved 1 file in ${inbox}.`), text);
    const [saved] = savedNames(text); assert.match(saved, new RegExp(`^\\d+-${file}$`)); assert.equal(contentOf(saved), content, name);
    assert.doesNotMatch(text, /[Tt]ab \d/); assert.match((await turbotab.call('tabs')).text, /^\* 1 "[^\n]*\n<\/page/m, 'the empty tab of a file is closed again');
  }
  const { text, failed } = await turbotab.call('open', { url: site.url + '/rows.csv' }); assert.equal(failed, false, text); assert.equal(contentOf(savedNames(text)[0]), 'a,b\n1,2\n'); assert.match(turboTabsOwnWords(text), /The address leads to a file, so this tab shows no new page\./);
});

test('a tab that a page opened for a file is closed only when it shows nothing', async () => {
  site.pages['/rows.csv'] = attachment('rows.csv', 'a,b\n1,2\n');
  await open('/tabs', `<button onclick="const w=window.open('');fetch('/tabs').then(()=>{w.location='/rows.csv'})">Export</button> <button onclick="const w=window.open('');w.document.write('<h1>Your report</h1><a href=/rows.csv>Get CSV</a>')">Report</button>`);
  const exported = await act('click "Export"'); assert.equal(contentOf(savedNames(exported.text)[0]), 'a,b\n1,2\n', exported.text); assert.match((await turbotab.call('tabs')).text, /^\* 1 "[^\n]*\n<\/page/m);
  assert.match((await act('click "Report"')).text, /opened tab \d+, which is now active\.[^]*Your report/); const { text } = await act('click "Get CSV"'); assert.equal(savedNames(text).length, 1, text);
  assert.match((await turbotab.call('look')).text, /Your report/, 'the tab with the report is still there');
});

test('a page that starts its download by itself is shown together with the file', async () => {
  site.pages['/setup'] = attachment('setup.bin', 'setup');
  for (const [name, html] of Object.entries({ script: "<script>location='/setup'</script>", 'load event': "<script>onload=()=>{location='/setup'}</script>", 'meta tag': '<meta http-equiv="refresh" content="0;url=/setup">', frame: '<iframe src="/setup"></iframe>' })) {
    const { text } = await open('/thanks', '<h1>Thanks</h1>' + html); assert.match(text, /# Thanks/, name); assert.equal(contentOf(savedNames(text)[0]), 'setup', name); assert.doesNotMatch(turboTabsOwnWords(text), /no new page/, name);
  }
});

test('a tab that a page opens first and sends to a file later is left in the same call', async () => {
  site.pages['/rows.csv'] = attachment('rows.csv', 'a,b\n1,2\n'); const later = ms => `const w=window.open('');setTimeout(()=>{w.location='/rows.csv'},${ms})`;
  await open('/exports', `<h1>Reports</h1><button onclick="${later(300)}">Soon</button> <button onclick="${later(1500)}">Late</button> <button onclick="this.textContent='Felt'">Press</button>`);
  const { text, failed } = await act('click "Soon"\nclick "Press"'); assert.equal(failed, false, text); assert.equal(savedNames(text).length, 1, text); assert.match(text, /Felt/); assert.doesNotMatch(text, /tab \d/i);
  // TurboTab follows timers of up to 600 ms, so the agent already knows this tab when the file comes.
  await open('/exports'); const number = (await act('click "Late"')).text.match(/opened tab (\d+), which is now active/)[1], told = `Tab ${number} closed. It was only there for a file.`;
  let after = ''; for (let i = 0; i < 40 && !after.includes(told); i++) { await sleep(100); after = (await turbotab.call('look')).text; }
  assert.ok(turboTabsOwnWords(after).includes(told), after); assert.match(after, /# Reports/); const last = (await act('click "Press"\nwait 10')).text; assert.match(last, /Felt/); assert.equal(savedNames(after + last).length, 1, after + last);
});

test('an answer waits for a slow file, also when the page opens in the same call', async () => {
  site.pages['/slow'] = slowFile('slow.bin', 50000); site.pages['/slow-too'] = slowFile('too.bin', 50000); site.pages['/late.txt'] = (req, res) => setTimeout(() => res.writeHead(200, { 'content-type': 'text/plain' }).end('late words'), 900);
  await open('/files', '<a href="/slow">Slow</a> <a href="/late.txt" download>Late</a> <a href="/slow-too" target="_blank">Slow in a tab</a>');
  const inTab = await act('click "Slow in a tab"'); assert.equal(contentOf(savedNames(inTab.text)[0]).length, 50000, inTab.text);
  const slow = await act('click "Slow"'); assert.equal(slow.failed, false, slow.text); assert.equal(contentOf(savedNames(slow.text)[0]), 'a'.repeat(50000));
  const late = await act(`open ${site.url}/files\nclick "Late"`); assert.equal(contentOf(savedNames(late.text)[0]), 'late words', late.text);
});

// Chrome drops the eleventh download of a second without a word, and a call right before counts too.
test('every file of several download links in one call is awaited, also after the tenth and before other steps', async () => {
  for (let i = 1; i <= 12; i++) site.pages[`/bill${i}`] = (req, res) => setTimeout(() => res.writeHead(200, { 'content-type': 'text/plain' }).end('bill ' + i), 150 + i * 10);
  const links = Array.from({ length: 12 }, (_, i) => `<a href="/bill${i + 1}" download="bill${i + 1}.txt">Bill ${i + 1}</a>`);
  site.pages['/quick'] = (req, res) => res.writeHead(200, { 'content-type': 'text/plain' }).end('quick');
  await open('/bills', `<p><a href="/quick" download="quick.txt">Quick</a></p> ${links.join(' ')} <button onclick="this.after('Pressed')">Press</button> <button onclick="document.querySelectorAll('a').forEach((a,i)=>i&&i<4&&a.click())">First three</button>`);
  assert.equal(savedNames((await act('click "Quick"')).text).length, 1); const { text } = await act([...links.map((_, i) => `click "Bill ${i + 1}"`), 'click "Press"'].join('\n')); assert.match(text, /Pressed/);
  assert.deepEqual(savedNames(text).map(contentOf).sort(), links.map((_, i) => 'bill ' + (i + 1)).sort(), text);
  await sleep(1100); assert.equal(savedNames((await act('click "First three"')).text).length, 3);
});

test('a download link that the page calls off costs no time', async () => {
  await open('/called-off', '<a href="/bill1" download onclick="event.preventDefault();this.after(\' Called off\')">Bill</a>');
  const start = performance.now(), { text, failed } = await act('click "Bill"'); assert.equal(failed, false); assert.match(text, /Called off/); assert.ok(performance.now() - start < 2000, text);
});

test('a download link that runs a script instead brings its file at once', async () => {
  await open('/made', `<a href="javascript:void make()" download="none.txt">Export</a><script>const make=()=>{const a=document.createElement('a');a.href=window.URL.createObjectURL(new Blob(['made here']));a.download='made.txt';a.click()}</script>`);
  const start = performance.now(), { text, failed } = await act('click "Export"'); assert.equal(failed, false, text); assert.equal(contentOf(savedNames(text)[0]), 'made here'); assert.doesNotMatch(text, /Still waiting/); assert.ok(performance.now() - start < 2000, text);
});

test('a file that breaks off fails the call and leaves nothing', async () => {
  site.pages['/cut'] = slowFile('cut.bin', 50000, { isCut: true }); await open('/cutting', '<a href="/cut">Cut</a> <button onclick="this.after(\'Pressed\')">Press</button>');
  const count = wholeFiles(inbox).length, { text, failed } = await act('click "Cut"');
  assert.equal(failed, true, text); assert.match(text, /^The steps ran, but the file did not arrive\.\n1 download failed and left no file\./); assert.equal(wholeFiles(inbox).length, count);
  assert.deepEqual(readdirSync(join(inbox, hiddenFolders(inbox)[0])), []); const next = await act('click "Press"'); assert.equal(next.failed, false); assert.match(next.text, /^Done\./);
});

test('a file that cannot be moved into the folder fails the call', async () => {
  const folder = newFolder(); site.pages['/stuck'] = attachment('stuck.txt', 'x');
  await withTurboTab(['--allow-private', '127.0.0.1', '--downloads', folder], {}, async v => {
    await v.call('tabs'); chmodSync(folder, 0o500); const { text, failed } = await v.call('open', { url: site.url + '/stuck' }); chmodSync(folder, 0o700);
    assert.equal(failed, true, text); assert.match(turboTabsOwnWords(text), /could not move a download to/); assert.deepEqual(readdirSync(join(folder, hiddenFolders(folder)[0])), []);
  });
});

test('a file that starts after the answer is announced and a wait step sees it through', async () => {
  site.pages['/later'] = slowFile('later.bin', 20000);
  await open('/timer', '<button onclick="this.after(\'Soon\');setTimeout(()=>location.href=\'/later\',1500)">Export</button>');
  assert.deepEqual(savedNames((await act('click "Export"')).text), []); await sleep(1700);
  const during = (await turbotab.call('look')).text; assert.match(turboTabsOwnWords(during), /Still downloading 1 file, \d+ bytes so far\. Do not start the download again\./);
  assert.equal(contentOf(savedNames((await act('wait 10')).text)[0]).length, 20000);
});

test('single commands save files too and wait for the whole file', async () => {
  site.pages['/export'] = slowFile('export.bin', 30000); site.pages['/broken'] = slowFile('broken.bin', 30000, { isCut: true }); site.pages['/start'] = '<h1>Export</h1><a href="/export">Export</a>';
  const folder = newFolder(), options = ['--allow-private', '127.0.0.1', '--downloads', folder];
  const [look, script, broken] = await Promise.all([run(['look', site.url + '/export', ...options]), run(['run', site.url + '/start', ...options], 'click "Export"'), run(['look', site.url + '/broken', ...options])]);
  for (const { code, out } of [look, script]) { assert.equal(code, 0, out); assert.equal(statSync(join(folder, savedNames(out)[0])).size, 30000); }
  assert.equal(broken.code, 1, broken.out); assert.deepEqual(hiddenFolders(folder), []); assert.equal(wholeFiles(folder).length, 2);
  const skipped = await run(['run', site.url + '/export', ...options], 'click "Export"'); assert.equal(skipped.code, 1, 'steps on an address that leads to a file did not run'); assert.equal(savedNames(skipped.out).length, 1, skipped.out);
});

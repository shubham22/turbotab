// The step `save` keeps the PDF, picture or text file that a tab shows, and only that very file.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { writePdfDocument } from './pdf_writer.mjs';
import { savedNames, startDownloads, startScriptedSite, turboTabsOwnWords, wholeFiles, withTurboTab } from './scripted_site.mjs';

let site; const downloads = startDownloads('turbotab-saving-'), { inbox, turbotab, act, newFolder } = downloads;
before(async () => { site = await startScriptedSite(); });
after(async () => { await downloads.stop(); site.close(); });
const open = async (path, html) => { site.pages[path] = html; return turbotab.call('open', { url: site.url + path }); };

test('save keeps the PDF, picture or text file of the tab with the login of the page', async () => {
  const pdf = writePdfDocument([['Invoice 1001']]), type = kind => ({ 'content-type': kind, 'cache-control': 'no-store' });
  site.pages['/enter'] = (req, res) => res.writeHead(200, { 'content-type': 'text/html', 'set-cookie': 'session=1' }).end('<h1>In</h1>');
  for (const [path, kind, body] of [['/invoice.pdf', 'application/pdf', pdf], ['/data.json', 'application/json', Buffer.from('{"a":1}')], ['/chart.svg', 'image/svg+xml', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>')]])
    site.pages[path] = (req, res) => /session=1/.test(req.headers.cookie ?? '') ? res.writeHead(200, type(kind)).end(body) : res.writeHead(403).end('No');
  site.pages['/framed'] = '<h1>Your invoice</h1><embed src="/invoice.pdf" type="application/pdf" width="600" height="400">';
  await turbotab.call('open', { url: site.url + '/enter' });
  for (const [path, file, body] of [['/invoice.pdf', 'invoice.pdf', pdf], ['/framed', 'invoice.pdf', pdf], ['/data.json', 'data.json', '{"a":1}'], ['/chart.svg', 'chart.svg', '<svg xmlns="http://www.w3.org/2000/svg"/>']]) {
    if (path !== '/data.json' && path !== '/chart.svg' && /headless.shell/.test(process.env.TURBOTAB_BROWSER)) continue;
    const { text, failed } = await act(`open ${site.url}${path}\nsave`); assert.equal(failed, false, path + text); const [saved] = savedNames(text);
    assert.match(saved, new RegExp(`^\\d+-${file.replace('.', '\\.')}$`)); assert.ok(readFileSync(join(inbox, saved)).equals(Buffer.from(body)), path);
  }
});

test('save keeps the very PDF on the screen, or says that it could not', { skip: /headless.shell/.test(process.env.TURBOTAB_BROWSER) && 'this browser has no PDF viewer' }, async () => {
  const pdf = writePdfDocument([['Statement for March']]), send = (res, headers = {}) => res.writeHead(200, { 'content-type': 'application/pdf', ...headers }).end(pdf), words = res => res.writeHead(200, { 'content-type': 'text/html' }).end('<h1>This link was used</h1>');
  let visits = 0; const once = headers => (req, res) => { if (visits++) words(res); else send(res, headers); };
  site.pages['/answer'] = (req, res) => { if (req.method === 'POST') send(res); else words(res); }; site.pages['/once.pdf'] = once(); site.pages['/once-only.pdf'] = once({ 'cache-control': 'no-store' });
  await open('/ask', '<form action="/answer" method="post"><button>Show</button></form>'); const answer = await act('click "Show"\nsave'); assert.equal(answer.failed, false, answer.text); assert.ok(readFileSync(join(inbox, savedNames(answer.text)[0])).equals(pdf));
  const first = await act(`open ${site.url}/once.pdf\nsave`); assert.equal(first.failed, false, first.text); assert.ok(readFileSync(join(inbox, savedNames(first.text)[0])).equals(pdf));
  visits = 0; const count = wholeFiles(inbox).length, second = await act(`open ${site.url}/once-only.pdf\nsave`); assert.equal(second.failed, true, second.text); assert.deepEqual(savedNames(second.text), []); assert.equal(wholeFiles(inbox).length, count);
  assert.match(turboTabsOwnWords(second.text), /did not keep it\. The tab still shows the PDF\./); assert.match((await turbotab.call('look')).text, /Statement for March/);
});

test('save says when the site sent another file than the one on the screen, or allows none', async () => {
  let visits = 0; site.pages['/feed.txt'] = (req, res) => res.writeHead(200, { 'content-type': 'text/plain', 'cache-control': 'no-store' }).end('part '.repeat(++visits));
  const { text, failed } = await act(`open ${site.url}/feed.txt\nsave`); assert.equal(failed, false, text); assert.match(turboTabsOwnWords(text), /The site sent 10 bytes when Chrome asked for the file again\. The file in the tab has 5 bytes/);
  site.pages['/raw.txt'] = (req, res) => res.writeHead(200, { 'content-type': 'text/plain', 'content-security-policy': "default-src 'none'; sandbox" }).end('raw words');
  const start = performance.now(), raw = await act(`open ${site.url}/raw.txt\nsave`); assert.equal(raw.failed, true, raw.text); assert.match(raw.text, /Nothing was saved\. The site put this file into a sandbox/); assert.ok(performance.now() - start < 5000);
});

test('save does not write a secret to a file', () => withTurboTab(['--only', 'localhost', '--secret', 'KEY@localhost', '--downloads', newFolder()], { KEY: 'correct-horse-9' }, async v => {
  site.pages['/token.txt'] = (req, res) => res.writeHead(200, { 'content-type': 'text/plain' }).end('your token is correct-horse-9'); const { text, failed } = await v.call('act', { steps: `open ${site.otherUrl}/token.txt\nsave` });
  assert.equal(failed, true, text); assert.match(text, /Nothing was saved\. The page shows a secret as plain text/); assert.doesNotMatch(text, /horse/);
}));

test('save is refused on a web page and without a folder for downloads', async () => {
  await open('/web', '<h1>A page</h1>'); const count = wholeFiles(inbox).length;
  const page = await act('save'); assert.equal(page.failed, true); assert.match(page.text, /This tab shows a web page/); assert.equal(wholeFiles(inbox).length, count);
  await withTurboTab(['--allow-private', '127.0.0.1'], {}, async v => {
    site.pages['/words.txt'] = (req, res) => res.writeHead(200, { 'content-type': 'text/plain' }).end('words');
    const { text, failed } = await v.call('act', { steps: `open ${site.url}/words.txt\nsave` }); assert.equal(failed, true); assert.match(text, /only when it is started with --downloads DIR/);
    const act = (await v.request('tools/list')).result.tools.find(t => t.name === 'act').description; assert.doesNotMatch(act, /save|upload/);
  });
  assert.match((await turbotab.request('tools/list')).result.tools.find(t => t.name === 'act').description, /\nsave \([^)]*\)/);
});

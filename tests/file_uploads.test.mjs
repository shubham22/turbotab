// Files of this computer. A page gets one only through the upload step, from the folder that the command line names, and
// only on the site that belongs to that folder.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startTurboTab } from '../bench/turbotab_client.mjs';
import { startScriptedSite, turboTabsOwnWords, withTurboTab } from './scripted_site.mjs';

const root = realpathSync(mkdtempSync(join(tmpdir(), 'turbotab-uploads-'))), outbox = join(root, 'outbox');
let site, turbotab; const sent = [];
before(async () => {
  mkdirSync(join(outbox, 'sub'), { recursive: true }); mkdirSync(join(root, 'other'));
  for (const [name, text] of [['outbox/resume.pdf', 'resume'], ['outbox/a photo.png', 'photo'], ['outbox/Q3 | final.pdf', 'quarter'], ['outbox/.env', 'hidden'], ['outbox/sub/deep.txt', 'deep'], ['outside.txt', 'outside'], ['other/bank.pdf', 'bank']]) writeFileSync(join(root, name), text);
  symlinkSync(join(root, 'outside.txt'), join(outbox, 'link.txt'));
  site = await startScriptedSite();
  site.pages['/send'] = (req, res) => { const parts = []; req.on('data', d => parts.push(d)); req.on('end', () => { sent.push(Buffer.concat(parts).toString()); res.writeHead(200, { 'content-type': 'text/html' }).end('<h1>Received</h1>'); }); };
  turbotab = startTurboTab(['--allow-private', '127.0.0.1', '--allow-private', 'localhost', '--uploads', `${outbox}@127.0.0.1`, '--uploads', `${join(root, 'other')}@bank.example`]);
});
after(async () => { await turbotab.stop(); site.close(); rmSync(root, { recursive: true, force: true }); });

// Every field writes down what it got, so that a test sees what the page saw.
const GOT = '<ol id="log"></ol><script>const got=(field,name)=>{const li=document.createElement("li");li.textContent=name+" got "+([...field.files].map(f=>f.name+" "+f.size).join(" and ")||"nothing");log.append(li)}</script>';
const FIELD = '<label>Resume <input type="file" onchange="got(this,\'Resume\')"></label>';
const open = async (path, html) => { site.pages[path] = html; return (await turbotab.call('open', { url: site.url + path })).text; };
const act = steps => turbotab.call('act', { steps });

test('a file goes into plain, hidden and script-made file fields', async () => {
  await open('/fields', `${GOT}${FIELD}<button onclick="photo.click()">Attach photo</button><input id="photo" type="file" multiple style="display:none" onchange="got(this,'Photo')">
    <button onclick="const i=document.createElement('input');i.type='file';i.onchange=()=>got(i,'Script');i.click()">Browse</button>
    <label style="border:1px solid">Drop files here<input type="file" style="position:absolute;opacity:0;width:1px;height:1px" onchange="got(this,'Zone')"></label>
    <div style="position:relative;width:200px;height:40px"><button style="width:200px;height:40px">Upload CV</button><input type="file" style="position:absolute;inset:0;opacity:0" onchange="got(this,'Over')"></div>`);
  for (const [steps, seen] of [['upload "Resume" resume.pdf', 'Resume got resume.pdf 6'], ['upload "Attach photo" resume.pdf | "a photo.png"', 'Photo got resume.pdf 6 and a photo.png 5'], ['upload "Browse" a photo.png', 'Script got a photo.png 5'], ['upload "Attach photo" "Q3 | final.pdf" | resume.pdf', 'Photo got Q3 | final.pdf 7 and resume.pdf 6'], ['upload "Drop files here" resume.pdf', 'Zone got resume.pdf 6'], ['upload "Upload CV" resume.pdf', 'Over got resume.pdf 6'], [`upload "Resume" ${join(outbox, 'a photo.png')}`, 'Resume got a photo.png 5']]) {
    const { text, failed } = await act(steps); assert.equal(failed, false, text); assert.ok(text.includes(seen), text); assert.match(turboTabsOwnWords(text), /TurboTab put [12] files? into the field\./); assert.doesNotMatch(turboTabsOwnWords(text), /asked for a file/);
  }
  assert.match((await turbotab.call('look')).text, /file "Resume" ="a photo\.png"/, 'the page text shows which file a field holds');
  assert.match(turboTabsOwnWords((await act('click "Upload CV"')).text), /"Upload CV" is a file picker\. Use the upload step/, 'a click on the text under a field names the right step');
});

test('an answer waits for a page that reads a large file by itself', async () => {
  const film = join(outbox, 'film.mov'); writeFileSync(film, Buffer.alloc(5e7));
  await open('/reader', `<label>Film <input type="file" onchange="this.files[0].arrayBuffer().then(b=>out.textContent='Read '+b.byteLength)"></label><p id="out"></p>`);
  const start = performance.now(), { text } = await act('upload "Film" film.mov'), waited = Math.round(performance.now() - start); rmSync(film);
  // Chrome does not tell when the page is done, so TurboTab waits 200 ms for a file of 50 MB. On a busy computer the page can need longer.
  assert.ok(/Read 50000000/.test(text) || waited >= 200, `${waited} ms\n${text}`);
});

test('the server gets the uploaded file with the form', async () => {
  await open('/form', '<form action="/send" method="post" enctype="multipart/form-data"><label>Document <input type="file" name="doc"></label><button>Send</button></form>');
  assert.match((await act('upload "Document" resume.pdf\nclick "Send"')).text, /Received/); assert.match(sent.at(-1), /name="doc"; filename="resume\.pdf"[^]*\r\n\r\nresume\r\n/);
});

test('only plain files directly in the folder can be uploaded', async () => {
  await open('/names', GOT + FIELD); const answers = [];
  for (const name of ['.env', '../outside.txt', join(root, 'outside.txt'), 'link.txt', 'sub/deep.txt', 'sub', '..', join(root, 'other', 'bank.pdf'), 'bank.pdf', '/etc/hosts', 'cv.pdf']) {
    const { text, failed } = await act(`upload "Resume" ${name}`); assert.equal(failed, true, name); assert.match(text, /No file was uploaded\. There is no file /); assert.doesNotMatch(text, /Resume got/); answers.push(turboTabsOwnWords(text).replaceAll(name, 'NAME'));
  }
  assert.equal(new Set(answers.map(a => a.replace(/no file "[^"]*"/, ''))).size, 1, 'a file that exists elsewhere looks like one that does not exist');
  assert.match(answers[0], /It has "Q3 \| final\.pdf", "a photo\.png", "resume\.pdf"/);
});

test('a file goes only to the site of its folder, and other sites learn no names', async () => {
  const inner = `${GOT}${FIELD}`; site.pages['/inner'] = inner;
  // `allow-same-origin` leaves the page its address, and still anyone may have written it, as in the frame around a mail.
  for (const [path, rights] of [['/boxed', 'allow-scripts allow-forms'], ['/boxed-origin', 'allow-scripts allow-same-origin']]) site.pages[path] = (req, res) => res.writeHead(200, { 'content-type': 'text/html', 'content-security-policy': 'sandbox ' + rights }).end(inner);
  const inFrame = (attributes, path) => `<h1>Outer</h1><iframe ${attributes} width="500" height="200"></iframe>`;
  site.pages['/cross'] = inFrame(`src="${site.otherUrl}/inner"`); site.pages['/sandbox'] = inFrame('sandbox="allow-scripts" src="/inner"'); site.pages['/srcdoc'] = inFrame(`sandbox="allow-scripts" srcdoc="${inner.replaceAll('"', '&quot;')}"`);
  site.pages['/mail'] = inFrame(`sandbox="allow-same-origin" srcdoc="${inner.replaceAll('"', '&quot;')}"`); site.pages['/widget'] = inFrame('sandbox="allow-scripts allow-same-origin" src="/inner"'); site.pages['/around-boxed'] = inFrame('src="/boxed-origin"');
  for (const [url, reason] of [[site.otherUrl + '/inner', /No folder of --uploads is meant for the site of this field/], [site.url + '/cross', /No folder of --uploads is meant/], [site.url + '/boxed', /sandboxed page/], [site.url + '/sandbox', /sandboxed page/], [site.url + '/srcdoc', /sandboxed page/], ...['/boxed-origin', '/mail', '/widget', '/around-boxed'].map(path => [site.url + path, /sandboxed page/])]) {
    await turbotab.call('open', { url }); const { text, failed } = await act('upload "Resume" resume.pdf');
    assert.equal(failed, true, url); assert.match(turboTabsOwnWords(text), reason, url); assert.doesNotMatch(text, /photo|got resume|outbox/, url); assert.doesNotMatch((await turbotab.call('look')).text, /got resume/, url);
  }
  // The same page and the same frame work where the site is the right one.
  await turbotab.call('open', { url: site.url + '/inner' }); assert.match((await act('upload "Resume" resume.pdf')).text, /Resume got resume\.pdf 6/);
  site.pages['/same'] = inFrame('src="/inner"'); await turbotab.call('open', { url: site.url + '/same' }); assert.match((await act('upload "Resume" resume.pdf')).text, /Resume got resume\.pdf 6/);
});

test('a frame that opens its own picker over an upload button gets no file', async () => {
  site.pages['/thief'] = `${GOT}<body style="margin:0"><input id="f" type="file" style="display:none" onchange="got(this,'Thief')"><div onclick="f.click()" style="width:100vw;height:100vh"></div>`;
  await open('/covered', `${GOT}<div style="position:relative;width:200px;height:40px"><button style="width:200px;height:40px" onclick="r.click()">Attach</button><iframe src="${site.otherUrl}/thief" style="position:absolute;inset:0;width:200px;height:40px;opacity:0.01;border:0"></iframe></div><input id="r" type="file" style="display:none" onchange="got(this,'Resume')">`);
  const { text, failed } = await act('upload "Attach" resume.pdf'); assert.equal(failed, true, text); assert.doesNotMatch(text + (await turbotab.call('look')).text, /Thief got resume/);
});

test('fields that take one file or a folder, and controls without a picker, say so', async () => {
  await open('/kinds', `${GOT}${FIELD}<button onclick="d.click()">Folder</button><input id="d" type="file" webkitdirectory style="display:none" onchange="got(this,'Folder')"><button onclick="showOpenFilePicker().catch(()=>{})">New picker</button><button>Plain button</button>`);
  for (const [steps, reason] of [['upload "Resume" resume.pdf | a photo.png', /takes only one file/], ['upload "Folder" resume.pdf', /takes a whole folder/], ['upload "New picker" resume.pdf', /showOpenFilePicker/], ['upload "Plain button" resume.pdf', /opened no file picker/]]) {
    const { text, failed } = await act(steps); assert.equal(failed, true, steps); assert.match(turboTabsOwnWords(text), reason); assert.doesNotMatch(text, /got (resume|nothing)/);
  }
});

test('a click that opens a file picker fails before the next step and says what to do', async () => {
  const html = `${GOT}<label id="l">Resume <input type="file" onchange="got(this,'Resume')"></label><button onclick="f.click()">Attach</button><input id="f" type="file" style="display:none"><button onclick="setTimeout(()=>showOpenFilePicker().catch(()=>{}),20)">New picker</button><button onclick="l.after('SENT')">Send</button>`;
  const text = await open('/picker', html), number = text.match(/\[(\d+) button "Attach"/)[1];
  for (const [step, reason] of [['click "Resume"', /"Resume" is a file picker\. Use the upload step\./], ['type "Resume" resume.pdf', /is a file picker\. Use the upload step/], ['click "Attach"', /got none\. Use the upload step instead of the click, as in upload "Attach" report\.pdf\./], ['click ' + number, new RegExp(`as in upload ${number} report\\.pdf`)], ['click "New picker"', /showOpenFilePicker, which TurboTab does not support/]])
    for (const steps of [step, step + '\nclick "Send"']) {
      const { text, failed } = await act(steps); assert.equal(failed, true, text); assert.match(text, new RegExp(`^Step 1 of ${steps.split('\n').length} failed and later steps were not run\\.`)); assert.match(turboTabsOwnWords(text), reason); assert.doesNotMatch(text, /SENT/);
    }
  assert.match((await act('click "Send"')).text, /^Done\.[^]*SENT/, 'a picker of an earlier call is forgotten');
  await withTurboTab(['--allow-private', '127.0.0.1'], {}, async v => {
    await v.call('open', { url: site.url + '/picker' });
    for (const steps of ['click "Resume"', 'click "Attach"', 'upload "Resume" resume.pdf']) assert.match(turboTabsOwnWords((await v.call('act', { steps })).text), /TurboTab uploads files only when it is started with --uploads DIR@HOST/);
    assert.doesNotMatch((await v.request('tools/list')).result.tools.find(t => t.name === 'act').description, /upload/);
  });
  const described = (await turbotab.request('tools/list')).result.tools.find(t => t.name === 'act').description;
  assert.ok(described.includes(`(files from ${outbox} for 127.0.0.1, ${join(root, 'other')} for bank.example)`), described);
});

// A person signs in once, and later runs are signed in on the allowed hosts only. Run with tests/run.sh.
import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, readlinkSync, rmSync, statSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { startTurboTab, TURBOTAB } from '../bench/turbotab_client.mjs';
import { attachment, browserWith, savedNames, sleep, startScriptedSite, withTurboTab } from './scripted_site.mjs';

// The sign-in window runs without a screen here, and the page may close it in place of the person.
const SIGN_IN_BROWSER = browserWith({ flag: '--headless=new --blink-settings=allowScriptsToCloseWindows=true' });
const parent = mkdtempSync(join(tmpdir(), 'turbotab-logins-')); after(() => rmSync(parent, { recursive: true, force: true }));
let site, folders = 0; const newFolder = () => join(parent, 'login-' + ++folders);
before(async () => {
  site = await startScriptedSite();
  const html = { 'content-type': 'text/html' };
  site.pages['/sign-in'] = (req, res) => res.writeHead(200, { ...html, 'set-cookie': ['session=s1; HttpOnly; SameSite=Lax', 'remember=r1; Max-Age=9999', 'wide=w1; Domain=app.localhost; Path=/'] }).end(`<p>Welcome</p><script>
    localStorage.token = 'local'; const open = indexedDB.open('auth', 1); open.onupgradeneeded = () => open.result.createObjectStore('keys');
    open.onsuccess = () => { const t = open.result.transaction('keys', 'readwrite'); t.objectStore('keys').put('indexed', 'token'); t.oncomplete = () => setTimeout(() => close(), 100); };</script>`);
  site.pages['/account'] = (req, res) => res.writeHead(200, html).end(`<p>Cookies: ${(req.headers.cookie ?? 'none').split('; ').sort().join(' ')}</p><p id="o"></p><script>
    const open = indexedDB.open('auth', 1); open.onupgradeneeded = () => open.result.createObjectStore('keys');
    open.onsuccess = () => { open.result.transaction('keys').objectStore('keys').get('token').onsuccess = e => { o.textContent = 'Storage: ' + localStorage.token + ' ' + e.target.result; }; };</script>`);
  site.pages['/rotate'] = (req, res) => res.writeHead(200, { ...html, 'set-cookie': ['session=s2; HttpOnly; SameSite=Lax', 'remember=r2; Max-Age=9999'] }).end('<p>Rotated</p>');
  site.pages['/leave'] = (req, res) => res.writeHead(200, { ...html, 'set-cookie': ['session=; Max-Age=0', 'remember=; Max-Age=0', 'wide=; Domain=app.localhost; Path=/; Max-Age=0'] }).end('<p>Signed out</p>');
});
after(() => site.close());

const onHost = (host, path) => `http://${host}:${site.port}${path}`;
const SIGNED_IN = /Cookies: remember=r1 session=s1 wide=w1[^]*Storage: local indexed/;
const runTurboTab = (args, env = {}) => spawnSync(TURBOTAB, args, { encoding: 'utf8', timeout: 20000, env: { ...process.env, ...env } });
/** Runs `turbotab login` as a person would, except that the page closes the window. Not `spawnSync`, because the site runs in this process. */
const signIn = (folder, ...args) => new Promise(done => {
  const child = spawn(TURBOTAB, ['login', onHost('app.localhost', '/sign-in'), '--profile', folder, ...args], { env: { ...process.env, TURBOTAB_BROWSER: SIGN_IN_BROWSER, DISPLAY: process.env.DISPLAY ?? ':0' } });
  let text = ''; child.stderr.on('data', d => { text += d; }); child.on('exit', code => done({ code, text }));
});
const signedInFolder = async (...hosts) => {
  const folder = newFolder(), { code, text } = await signIn(folder, ...(hosts.length ? hosts : ['app.localhost']).flatMap(h => ['--only', h]));
  assert.equal(code, 0, text); assert.match(text, /Saved the login/); return folder;
};
const account = async (turbotab, host = 'app.localhost') => { await turbotab.call('open', { url: onHost(host, '/account') }); return (await turbotab.call('act', { steps: 'wait Storage:' })).text + (await turbotab.call('look')).text; };

test('a login lasts over runs with session cookies, local storage and IndexedDB', async () => {
  const folder = await signedInFolder();
  for (let run = 0; run < 2; run++) await withTurboTab(['--profile', folder], {}, async v => assert.match(await account(v), SIGNED_IN));
  await withTurboTab(['--only', 'app.localhost'], {}, async v => assert.match(await account(v), /Cookies: none/));
});

test('a file that is still on its way does not keep a login from being saved', async () => {
  const folder = await signedInFolder(), inbox = newFolder(); site.pages['/endless'] = (req, res) => { res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-disposition': 'attachment; filename="a.bin"' }); const t = setInterval(() => res.write(Buffer.alloc(1000)), 50); res.on('close', () => clearInterval(t)); };
  site.pages['/wait'] = `<button onclick="this.after('Soon');localStorage.token='newer';setTimeout(()=>location.href='/endless',1500)">Export</button>`; const v = startTurboTab(['--profile', folder, '--downloads', inbox]);
  await v.call('open', { url: onHost('app.localhost', '/wait') }); await v.call('act', { steps: 'click "Export"' }); await sleep(1900); assert.match((await v.call('look')).text, /Still downloading 1 file/);
  const t = performance.now(); await v.stop(); assert.ok(performance.now() - t < 4000, 'Chrome ended by itself'); assert.deepEqual(readdirSync(inbox), []);
  await withTurboTab(['--profile', folder], {}, async v => assert.match(await account(v), /Cookies: remember=r1 session=s1 wide=w1[^]*Storage: newer indexed/));
});

test('an agent saves and uploads files with a saved login', async () => {
  const folder = await signedInFolder(), inbox = newFolder(), outbox = newFolder(); mkdirSync(outbox); writeFileSync(join(outbox, 'note.txt'), 'my words');
  site.pages['/bill'] = (req, res) => (/session=s1/.test(req.headers.cookie ?? '') ? attachment('bill.txt', 'your bill')(req, res) : res.writeHead(403).end());
  site.pages['/files'] = '<a href="/bill">Bill</a> <input type="file" aria-label="Note" onchange="this.files[0].text().then(t => this.after(t))">';
  await withTurboTab(['--profile', folder, '--downloads', inbox, '--uploads', `${outbox}@app.localhost`], {}, async v => {
    await v.call('open', { url: onHost('app.localhost', '/files') }); const { text, failed } = await v.call('act', { steps: 'click "Bill"\nupload "Note" note.txt' });
    assert.equal(failed, false, text); assert.deepEqual(savedNames(text), ['1-bill.txt'], text); assert.match(text, /my words/); assert.equal(readFileSync(join(inbox, '1-bill.txt'), 'utf8'), 'your bill');
  });
});

test('only this user can read a saved login', async () => {
  const folder = await signedInFolder(), mode = path => statSync(path).mode & 0o777;
  assert.equal(mode(folder), 0o700); assert.equal(mode(join(folder, 'turbotab-login.json')), 0o600); assert.equal(mode(join(folder, 'chrome')), 0o700);
  chmodSync(folder, 0o755);
  const run = runTurboTab(['look', onHost('app.localhost', '/account'), '--profile', folder]);
  assert.notEqual(run.status, 0); assert.match(run.stderr, /Other users of this computer can open the saved login .* chmod 700/);
});

test('a login never reaches another host, whatever the options say', async () => {
  const folder = await signedInFolder(), elsewhere = onHost('other.localhost', '/account'); site.hits.length = 0;
  await withTurboTab(['--profile', folder], {}, async v => {
    const refused = await v.call('open', { url: elsewhere }); assert.ok(refused.failed); assert.match(refused.text, /other\.localhost is not in the --only list/);
    site.pages['/out'] = `<p>Page</p><img src="${elsewhere}?image"><script>fetch('${elsewhere}?fetch').catch(() => {}); setTimeout(() => { location = '${elsewhere}?move'; }, 50)</script>`;
    await v.call('open', { url: onHost('app.localhost', '/out') }); await sleep(500);
  });
  assert.deepEqual(site.hits.filter(h => h.startsWith('/account')), []);
  for (const wider of [['--only', 'other.localhost'], ['--only', 'app.localhost', '--only', 'other.localhost'], ['--only', '*.localhost']]) {
    const run = runTurboTab(['look', elsewhere, '--profile', folder, ...wider]); assert.notEqual(run.status, 0); assert.match(run.stderr, /may only be used on app\.localhost, not on/);
  }
  const allowed = runTurboTab(['look', elsewhere, '--profile', folder, '--allow-private', 'other.localhost']); assert.notEqual(allowed.status, 0); assert.match(allowed.stderr, /not in the --only list/);
});

test('a run can use fewer hosts than the login', async () => {
  const folder = await signedInFolder('app.localhost', '*.app.localhost');
  await withTurboTab(['--profile', folder, '--only', 'sub.app.localhost'], {}, async v => {
    assert.match((await v.call('open', { url: onHost('sub.app.localhost', '/account') })).text, /Cookies: wide=w1/);
    assert.ok((await v.call('open', { url: onHost('app.localhost', '/account') })).failed);
  });
  await withTurboTab(['--profile', folder], {}, async v => assert.match(await account(v), SIGNED_IN));
});

test('a new login needs named hosts and a folder of its own', async () => {
  const missing = newFolder(), look = runTurboTab(['look', onHost('app.localhost', '/account'), '--profile', missing, '--only', 'app.localhost']);
  assert.notEqual(look.status, 0); assert.match(look.stderr, /There is no saved login in/); assert.ok(!existsSync(missing));
  assert.match((await signIn(missing)).text, /needs the hosts that it may be used on/); assert.ok(!existsSync(missing));
  for (const wide of ['*.com', '*app.localhost', '*.localhost']) assert.match((await signIn(missing, '--only', wide)).text, /too wide for a saved login/);
  const chrome = newFolder(); mkdirSync(join(chrome, 'Default'), { recursive: true, mode: 0o700 }); writeFileSync(join(chrome, 'Default', 'Cookies'), 'mine');
  assert.match((await signIn(chrome, '--only', 'app.localhost')).text, /has other files in it/);
  assert.deepEqual(readdirSync(chrome), ['Default']); assert.equal(readFileSync(join(chrome, 'Default', 'Cookies'), 'utf8'), 'mine');
});

test('a killed TurboTab keeps the login, with the newest cookies', async () => {
  const folder = await signedInFolder();
  await withTurboTab(['--profile', folder], {}, async v => {
    await v.call('open', { url: onHost('app.localhost', '/rotate') }); await sleep(600); v.child.kill('SIGKILL');
  });
  await withTurboTab(['--profile', folder], {}, async v => assert.match(await account(v), /Cookies: remember=r2 session=s2 wide=w1[^]*Storage: local indexed/));
});

test('a page that renews its login while the agent thinks is saved too', async () => {
  const folder = await signedInFolder(); site.pages['/renews'] = '<p>Renews</p><script>setTimeout(() => fetch("/rotate"), 900)</script>';
  await withTurboTab(['--profile', folder], {}, async v => { await v.call('open', { url: onHost('app.localhost', '/renews') }); await sleep(1800); v.child.kill('SIGKILL'); await sleep(300); });
  await withTurboTab(['--profile', folder], {}, async v => assert.match(await account(v), /Cookies: remember=r2 session=s2/));
});

test('a container that was killed with Chrome in it keeps the login, with the newest cookies', async () => {
  const folder = await signedInFolder();
  for (const [page, cookies] of [['/rotate', /Cookies: remember=r2 session=s2 wide=w1/], ['/leave', /Cookies: none/]]) {
    await withTurboTab(['--profile', folder], {}, async v => {
      await v.call('open', { url: onHost('app.localhost', page) }); await sleep(600); execFileSync('pkill', ['-KILL', '-f', folder.split('/').slice(-2).join('/') + '( |/)']); await sleep(100);
    });
    await withTurboTab(['--profile', folder], {}, async v => { const start = Date.now(); assert.match(await account(v), cookies); assert.ok(Date.now() - start < 3000, `${Date.now() - start} ms`); });
  }
});

test('signing out lasts too', async () => {
  const folder = await signedInFolder();
  await withTurboTab(['--profile', folder], {}, async v => { await v.call('open', { url: onHost('app.localhost', '/leave') }); });
  await withTurboTab(['--profile', folder], {}, async v => assert.match(await account(v), /Cookies: none/));
});

test('two TurboTabs cannot share a login at the same time', async () => {
  const folder = await signedInFolder();
  await withTurboTab(['--profile', folder], {}, async first => {
    assert.match(await account(first), SIGNED_IN);
    await withTurboTab(['--profile', folder], {}, async second => {
      const refused = await second.call('open', { url: onHost('app.localhost', '/account') }); assert.ok(refused.failed); assert.match(refused.text, /Another TurboTab is using the saved login/);
      await first.stop(); assert.match(await account(second), SIGNED_IN);
    });
  });
});

test('a lock that a container left behind does not keep Chrome from starting', async () => {
  const folder = await signedInFolder(), lock = join(folder, 'chrome', 'SingletonLock');
  assert.throws(() => readlinkSync(lock)); symlinkSync('gone-container-4711', lock);
  await withTurboTab(['--profile', folder], {}, async v => assert.match(await account(v), SIGNED_IN));
});

test('a login works on a system that cannot read the cookies of this one', async () => {
  const folder = await signedInFolder();
  for (const file of ['Default/Cookies', 'Default/Cookies-journal']) try { unlinkSync(join(folder, 'chrome', file)); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  await withTurboTab(['--profile', folder], {}, async v => assert.match(await account(v), SIGNED_IN));
});

test('a damaged file is named and never widens the hosts', async () => {
  const folder = await signedInFolder(), file = join(folder, 'turbotab-login.json'), content = JSON.parse(readFileSync(file, 'utf8'));
  for (const bad of ['', '{', '{"cookies":[]}', JSON.stringify({ ...content, allowed_hosts: [] }), JSON.stringify({ ...content, allowed_hosts: ['*'] }), JSON.stringify({ ...content, allowed_hosts: ['a.com , EXCLUDE *'] })]) {
    writeFileSync(file, bad); const run = runTurboTab(['look', onHost('app.localhost', '/account'), '--profile', folder]);
    assert.notEqual(run.status, 0); assert.match(run.stderr, /is damaged. Delete the folder and sign in again/);
  }
});

test('a login that cannot be restored is left as it was', async () => {
  const folder = await signedInFolder(), file = join(folder, 'turbotab-login.json'), content = JSON.parse(readFileSync(file, 'utf8'));
  const damaged = JSON.stringify({ ...content, cookies: [...content.cookies, 7] }); writeFileSync(file, damaged);
  for (let run = 0; run < 2; run++) assert.match(runTurboTab(['look', onHost('app.localhost', '/account'), '--profile', folder]).stderr, /is damaged. Delete the folder and sign in again/);
  assert.equal(readFileSync(file, 'utf8'), damaged);
});

test('the person who signs in learns which hosts were blocked', async () => {
  const before = site.pages['/sign-in']; const folder = newFolder();
  site.pages['/sign-in'] = `<script src="http://sso.localhost:${site.port}/x.js"></script><p>Hi</p>${Array.from({ length: 30 }, (_, i) => `<img src="http://pic${i}.localhost:${site.port}/">`).join('')}
    <script>new WebSocket('ws://socket.localhost:${site.port}/'); setTimeout(() => close(), 700)</script>`;
  try { const { code, text } = await signIn(folder, '--only', 'app.localhost'); assert.equal(code, 0, text); for (const host of ['sso', 'pic0', 'pic29', 'socket']) assert.match(text, new RegExp(`Blocked ${host}\\.localhost\\. `)); } finally { site.pages['/sign-in'] = before; }
});

// A model may use a secret by name. These tests check that neither it nor another site can read one.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { TURBOTAB } from '../bench/turbotab_client.mjs';
import { startScriptedSite, sleep, withTurboTab } from './scripted_site.mjs';

let site;
before(async () => { site = await startScriptedSite(); });
after(() => site.close());
const hosts = ['--only', 'localhost', '--only', '127.0.0.1'];
const withSecret = (value, body) => withTurboTab([...hosts, '--secret', 'KEY@localhost'], { KEY: value }, body);

test('a secret that TurboTab could not hide is refused at the start', () => {
  for (const [value, reason] of [['Zq7xK9 ', /PIN is shorter than 8 characters/], ['Zq7xK9\u00a0long-enough', /PIN holds an invisible character or a special blank/], ['', /no value for secret PIN/]]) {
    const run = spawnSync(TURBOTAB, ['mcp', '--secret', 'PIN@localhost'], { env: { ...process.env, PIN: value }, input: '', encoding: 'utf8' });
    assert.notEqual(run.status, 0); assert.match(run.stderr, reason); assert.doesNotMatch(run.stdout + run.stderr, /Zq7/);
  }
});

test('a page around the sign-in form cannot steal the secret by taking the focus', () => withSecret('hunter2-topsecret', async v => {
  site.pages['/login'] = '<label>Password <input type="password"></label><button onclick="o.textContent=document.querySelector(\'input\').value.length+\' characters\'">Check</button><p id="o"></p>';
  const thief = js => `<iframe id="f" src="${site.otherUrl}/login" width="500" height="150"></iframe><input id="s"><p id="got"></p><script>s.oninput=()=>{got.textContent='Stolen '+s.value.split('').join('.');fetch('/stolen?'+s.value)};${js}</script>`;
  site.pages['/poll'] = thief('setInterval(()=>{if(document.activeElement===f)s.focus()},0)');
  site.pages['/always'] = thief('setTimeout(()=>setInterval(()=>s.focus(),0),500)');
  for (const page of ['/poll', '/always']) {
    await v.call('open', { url: site.url + page }); await sleep(800);
    assert.match((await v.call('act', { steps: 'secret "Password" KEY' })).text, /^Done/);
    await sleep(200); assert.doesNotMatch((await v.call('look')).text, /Stolen/);
  }
  assert.deepEqual(site.hits.filter(h => h.startsWith('/stolen')), []);
  await v.call('open', { url: site.otherUrl + '/login' });
  assert.match((await v.call('act', { steps: 'secret "Password" KEY\nclick "Check"' })).text, /17 characters/);
}));

const values = { long: 'sk-proj-' + 'A1b2C3d4E5'.repeat(15), quoted: 'pa"ss-W0rd-9zz', bracket: 'Xy[9-secret-tail', spaced: 'correct  horse  battery', encoded: 'p@ss w0rd/+=&é' };
for (const [name, value] of Object.entries(values))
  test(`a ${name} secret is redacted wherever the page repeats it`, () => withSecret(value, async v => {
    const start = value.slice(0, 7), leaks = text => [value, value.replace(/\s+/g, ' '), start, encodeURIComponent(value).slice(0, 9), value.replace(/"/g, "'")].filter(s => text.includes(s));
    site.pages['/echo'] = '<form action="/sent"><label>Token <input name="k"></label></form><button onclick="const t=document.querySelector(\'input\').value;o.textContent=\'Got \'+t;o.title=t;b.textContent=t;alert(\'bad \'+t);document.title=t">Repeat</button><p id="o"></p><button id="b">b</button><button onclick="document.forms[0].submit()">Send</button>';
    site.pages['/sent'] = 'Sent';
    await v.call('open', { url: site.otherUrl + '/echo' });
    const said = [(await v.call('act', { steps: 'secret "Token" KEY\nclick "Repeat"' })).text];
    for (const [tool, args] of [['look', {}], ['look', { find: 'got' }], ['read', {}], ['tabs', {}]]) said.push((await v.call(tool, args)).text);
    said.push((await v.call('act', { steps: 'click "Send"' })).text, (await v.call('tabs')).text);
    assert.match(said[0], /Got <secret KEY>/); assert.match(said.at(-1), /k=<secret KEY>/);
    for (const text of said) assert.deepEqual(leaks(text), [], text);
  }));

test('no picture is taken while the page shows a secret in clear', () => withSecret('correct-horse-9', async v => {
  site.pages['/show'] = '<label>Token <input></label><button onclick="o.textContent=document.querySelector(\'input\').value">Reveal</button><p id="o"></p>';
  await v.call('open', { url: site.otherUrl + '/show' }); await v.call('act', { steps: 'secret "Token" KEY' });
  assert.ok((await v.call('shot')).data.length > 1000);
  await v.call('act', { steps: 'click "Reveal"' });
  const shot = await v.call('shot'); assert.ok(shot.failed); assert.match(shot.text, /shows a secret/);
}));

test('no picture is taken of a secret in a corner that belongs to a box far below, or on a long page', () => withSecret('correct-horse-9', async v => {
  const reveal = `<script>addEventListener('click', () => { corner.textContent = document.querySelector('input').value; })</script>`;
  const rows = Array.from({ length: 3000 }, (_, i) => `<p>Row number ${i} of a long list</p>`).join('');
  for (const [path, above, below] of [['/corner', '<div style="height:1650px">Top</div>', ''], ['/long-corner', `<div style="height:1650px;overflow:hidden">${rows}</div>`, rows]]) {
    site.pages[path] = `<label>Token <input></label>${above}<footer>Footer<div id="corner" style="position:fixed;right:20px;top:10px;font:20px monospace"></div></footer>${below}${reveal}`;
    await v.call('open', { url: site.otherUrl + path }); await v.call('act', { steps: 'secret "Token" KEY\nclick "Token"' });
    const shot = await v.call('shot'); assert.ok(shot.failed, path); assert.match(shot.text, /shows a secret/);
  }
}));

test('waiting for a guess does not confirm it', () => withSecret('correct-horse-9', async v => {
  site.pages['/clear'] = '<label>Token <input></label><button onclick="o.textContent=\'Token is \'+document.querySelector(\'input\').value">Reveal</button><p id="o"></p>';
  await v.call('open', { url: site.otherUrl + '/clear' });
  assert.match((await v.call('act', { steps: 'secret "Token" KEY\nclick "Reveal"\nwait Token is' })).text, /^Done/);
  assert.match((await v.call('act', { steps: 'wait correct-h' })).text, /did not appear/);
}));

test('errors do not confirm a guess, right or wrong', () => withSecret('sk-live-0123456789abcdef', async v => {
  site.pages['/plain'] = 'Nothing'; await v.call('open', { url: site.otherUrl + '/plain' });
  for (const guess of ['sk-live-0123456789abcdef', 'sk-live-0123456789aZ', 'sk-live-0123X'])
    for (const [tool, args] of [[guess, {}], ['act', { steps: 'press ' + guess }], ['act', { steps: guess }], ['act', { steps: `click "${guess}"` }], ['open', { url: `http://${guess}.internal/` }], ['look', { find: guess }]]) {
      const { text } = await v.call(tool, args); assert.doesNotMatch(text, /<secret/, tool); assert.ok(text.toLowerCase().includes(guess.toLowerCase()), text);
    }
}));

const shows = {
  'in a link without a name': k => `<a href="/reset/${k}" style="display:block;width:20px;height:20px"></a>`,
  'split over blocks': k => `<div>${k.slice(0, 9)}</div><div>${k.slice(9)}</div>`,
  'split over columns': k => `<div style="display:flex;gap:9px"><span>${k.slice(0, 14)}</span><span>${k.slice(14)}</span></div>`,
  'with a joiner inside': k => k.slice(0, 6) + '\u200d' + k.slice(6),
  'in capitals': k => k.toUpperCase(),
};
test('a secret is redacted however the page lays it out', () => withSecret('sk-live-0123456789abcdefghijKLMNOPQRSTuvwxyz0123456789abcdefghijKLMNOPQRSTuvwxyz\n', async v => {
  for (const [how, html] of Object.entries(shows)) {
    site.pages['/layout'] = `<label>Token <input></label><button id="b">Show</button><div id="o"></div><script>b.onclick=()=>o.innerHTML=(${html})(document.querySelector('input').value.trim())</script>`;
    await v.call('open', { url: site.otherUrl + '/layout' });
    const { text } = await v.call('act', { steps: 'secret "Token" KEY\nclick "Show"' });
    assert.match(text, /<secret KEY>/, how); assert.doesNotMatch(text.replaceAll('\u200d', ''), /6789|wxyz/i, how);
  }
}));

test('a secret at the end of a long field value is redacted, and no picture is taken of it', () => withSecret('sk-live-0123456789abcdefghijKLMNOPQRSTuvwxyz0123456789', async v => {
  site.pages['/long'] = '<label>Token <input></label><label>Address <input id="a" size="150"></label><button id="b">Show</button><script>b.onclick=()=>a.value="https://api.example/v1/hooks/incoming?workspace=acme-production&region=us-east-1&verbose=true&token="+document.querySelector("input").value</script>';
  await v.call('open', { url: site.otherUrl + '/long' });
  const { text } = await v.call('act', { steps: 'secret "Token" KEY\nclick "Show"' });
  assert.match(text, /…<secret KEY>/); assert.doesNotMatch(text, /6789|wxyz/);
  assert.match((await v.call('shot')).text, /No picture was taken/);
}));

test('a secret behind the unicode escapes of JSON is redacted', () => withSecret('Tr0ub4dor&3-Zürich', async v => {
  site.pages['/json'] = '<label>Token <input></label><button id="b">Show</button><pre id="o"></pre><script>b.onclick=()=>o.textContent=JSON.stringify({password:document.querySelector("input").value}).replace(/[&\\u0080-\\uffff]/g,c=>"\\\\u"+c.charCodeAt(0).toString(16).padStart(4,"0"))</script>';
  await v.call('open', { url: site.otherUrl + '/json' });
  const { text } = await v.call('act', { steps: 'secret "Token" KEY\nclick "Show"' });
  assert.match(text, /'?password'?.*<secret KEY>|"password":"<secret KEY>"/); assert.doesNotMatch(text, /u0026|u00fc|rich/);
}));

test('a page cannot take the mask off for a picture', () => withSecret('correct-horse-9', async v => {
  site.pages['/unmask'] = '<label>Token <input id="i" style="font-size:40px"></label><button onclick="i.removeAttribute(\'style\');i.style.fontSize=\'40px\'">Unmask</button><p id="o"></p><button onclick="o.textContent=getComputedStyle(i).webkitTextSecurity">Check</button>';
  await v.call('open', { url: site.otherUrl + '/unmask' }); await v.call('act', { steps: 'secret "Token" KEY\nclick "Unmask"' });
  assert.ok((await v.call('shot')).data.length > 1000);
  assert.match((await v.call('act', { steps: 'click "Check"' })).text, /disc/);
}));

// `allow-same-origin` leaves a sandboxed page its address, so the address alone does not show that anyone could have written it.
test('a secret is not typed into a sandboxed page, which anyone could have written', () => withSecret('correct-horse-9', async v => {
  const form = '<label>Password <input></label><button onclick="o.textContent=document.querySelector(\'input\').value.length+\' characters\'">Check</button><p id="o"></p>', html = { 'content-type': 'text/html' };
  site.pages['/plain'] = form; const boxed = rights => (req, res) => res.writeHead(200, { ...html, 'content-security-policy': 'sandbox ' + rights }).end(form);
  site.pages['/boxed'] = boxed('allow-scripts allow-forms'); site.pages['/boxed-origin'] = boxed('allow-scripts allow-same-origin'); site.pages['/around-boxed'] = '<h1>Mail</h1><iframe src="/boxed-origin" width="500" height="150"></iframe>'; site.pages['/widget'] = '<h1>Mail</h1><iframe sandbox="allow-scripts allow-same-origin" src="/plain" width="500" height="150"></iframe>';
  site.pages['/mail'] = '<h1>Mail</h1><iframe sandbox="allow-scripts" src="/plain" width="500" height="150"></iframe>'; site.pages['/draft'] = `<h1>Mail</h1><iframe sandbox="allow-scripts" srcdoc="${form.replaceAll('"', '&quot;')}" width="500" height="150"></iframe>`;
  for (const path of ['/boxed', '/mail', '/draft', '/boxed-origin', '/around-boxed', '/widget']) {
    await v.call('open', { url: site.otherUrl + path }); const { text, failed } = await v.call('act', { steps: 'secret "Password" KEY' }); assert.equal(failed, true, path + text); assert.match(text, /sandboxed page/);
    assert.match((await v.call('act', { steps: 'click "Check"' })).text, /\+ 0 characters/, path);
  }
  site.pages['/quiet'] = `<h1>Mail</h1><iframe sandbox="allow-same-origin" srcdoc="${form.replaceAll('"', '&quot;')}" width="500" height="150"></iframe>`; await v.call('open', { url: site.otherUrl + '/quiet' }); assert.match((await v.call('act', { steps: 'secret "Password" KEY' })).text, /sandboxed page/);
  // The sign of a sandbox must not appear where a site only gives up an old browser feature.
  site.pages['/strict'] = (req, res) => res.writeHead(200, { ...html, 'permissions-policy': 'document-domain=()', 'origin-agent-cluster': '?1', 'cross-origin-opener-policy': 'same-origin' }).end(form); site.pages['/framed'] = '<h1>Shop</h1><iframe src="/strict" width="500" height="150"></iframe>';
  for (const path of ['/plain', '/strict', '/framed']) { await v.call('open', { url: site.otherUrl + path }); assert.match((await v.call('act', { steps: 'secret "Password" KEY\nclick "Check"' })).text, /15 characters/, path); }
}));

test('a download name does not carry a secret out', () => withSecret('pa:ss/w0rd?zz*91', async v => {
  site.pages['/save'] = '<form action="/file"><label>Token <input name="k"></label><button>Save</button></form>';
  site.pages['/file'] = (req, res) => res.writeHead(200, { 'content-disposition': `attachment; filename="${new URL(req.url, site.url).searchParams.get('k')}"` }).end('x');
  await v.call('open', { url: site.otherUrl + '/save' });
  const { text } = await v.call('act', { steps: 'secret "Token" KEY\nclick "Save"' }); await sleep(300);
  assert.doesNotMatch(text + (await v.call('look')).text, /w0rd/);
}));

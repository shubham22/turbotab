// Page shapes found on real sites: styled inputs, code, drawings, menus, inner scrollers, popups.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startTurboTab } from '../bench/turbotab_client.mjs';
import { startScriptedSite, sleep, turboTabsOwnWords } from './scripted_site.mjs';

let site, turbotab;
before(async () => { site = await startScriptedSite(); turbotab = startTurboTab(['--allow-private', '127.0.0.1', '--allow-private', 'localhost']); });
after(async () => { await turbotab.stop(); site.close(); });
const open = async (path, html) => { if (html !== undefined) site.pages[path] = html; return (await turbotab.call('open', { url: site.url + path })).text; };
const act = async steps => (await turbotab.call('act', { steps })).text;
const HIDDEN = 'position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0,0,0,0)';

test('a hidden checkbox is used through its label', async () => {
  assert.match(await open('/toggle', `<input type="checkbox" id="c" style="${HIDDEN}"><label for="c">Dark mode</label>`), /\[\d+ checkbox "Dark mode"\]/);
  assert.match(await act('click "Dark mode"'), /checkbox "Dark mode" checked/);
});

test('a control that its container cuts off is not clicked blindly', async () => {
  await open('/cut', '<div style="width:100px;height:20px;overflow:hidden;position:relative"><button style="position:absolute;top:60px" onclick="document.title=1">Below</button></div>');
  assert.match(await act('click "Below"'), /Done|cannot be clicked/); // Chrome may scroll the container, which is fine
});

test('code keeps its lines and indentation', async () => {
  await open('/code', '<main><p>Run this</p><pre>def add(a, b):\n    return a + b\n\nprint(add(1, 2))</pre></main>');
  assert.match((await turbotab.call('read')).text, /def add\(a, b\):\n    return a \+ b\nprint/);
});

test('reading an article leaves out the menus around it', async () => {
  const read = async (path, body) => { await open(path, body); return (await turbotab.call('read')).text; };
  const menu = '<nav>Main menu</nav><div role="navigation">On this page</div>';
  const inner = await read('/inner-main', `<main><aside>Sidebar</aside><main>${menu}<h1>Refunds</h1><p>Paid back in 5 days</p><aside>Caution, gift cards are excluded</aside></main></main>`);
  assert.match(inner, /# Refunds\nPaid back in 5 days\nCaution, gift cards are excluded/, 'documentation sites put warnings into an aside'); assert.doesNotMatch(inner, /Sidebar|Main menu|On this page/);
  assert.match(await read('/only-menu', `<main>${menu}</main>`), /Main menu\nOn this page/, 'a page that has nothing but menus still shows them');
});

test('reading an article never loses text to an unusual page structure', async () => {
  const text = 'The parcel arrives in five days.', foot = '<footer>Copyright</footer>';
  const pages = {
    'the inner main has no headline': `<main><h1>Guide</h1><p>${text}</p><main>Related pages</main></main>`,
    'the inner main has only the headline': `<main><main><h1>Guide</h1></main><p>${text}</p></main>`,
    'the inner main hides its headline': `<main><h1>Guide</h1><p>${text}</p><main><h1 style="display:none">x</h1>Widget</main></main>`,
    'the text is in a navigation element': `<main><h1>Guide</h1><div role="navigation"><p>${text}</p></div></main>${foot}`,
    'the headline is in a navigation element': `<main><nav><h1>Guide</h1></nav><p>${text}</p></main>${foot}`,
    'everything is in a navigation element': `<main role="navigation"><h1>Guide</h1><p>${text}</p></main>${foot}`,
    'there is no main': `<nav><h1>Guide</h1><p>${text}</p></nav>${foot}`,
  };
  let n = 0;
  for (const [why, body] of Object.entries(pages)) {
    await open('/unusual' + ++n, body); const { text: answer } = await turbotab.call('read');
    assert.match(answer, /# Guide/, why); assert.ok(answer.includes(text), why);
  }
});

test('closed details that the page shows with CSS are read, and those it still hides are not', async () => {
  const menu = '<details><summary style="display:none">Menu</summary>Start here <a href="#a">Introduction</a></details>';
  assert.match(await open('/shown', `<style>details::details-content{content-visibility:visible}</style>${menu}`), /Start here[^]*link "Introduction"/);
  assert.doesNotMatch(await open('/folded', menu), /Start here|Introduction/);
});

test('details that a page restyles are read as soon as they have unfolded', async () => {
  const styles = 'details::details-content{display:block;padding:8px;color:#fff;background:#123;font-size:13px;opacity:0;height:0;overflow:clip;transition:opacity 2s,height 2s,content-visibility 2s allow-discrete;interpolate-size:allow-keywords}details[open]::details-content{opacity:1;height:auto}';
  assert.doesNotMatch(await open('/styled', `<style>${styles}</style><details><summary>Shipping</summary>Ships in 2 days<p>From Ghent</p></details>`), /2 days|Ghent/);
  assert.match(await act('click "Shipping"'), /Ships in 2 days[^]*From Ghent/);
  assert.match(await open('/styled-open', `<style>${styles}</style><details open><summary>Shipping</summary>Ships in 2 days<p>From Ghent</p></details>`), /Ships in 2 days[^]*From Ghent/);
});

test('closed details show only their summary until opened', async () => {
  assert.doesNotMatch(await open('/details', '<details><summary>Shipping</summary><p>Ships in 2 days</p></details>'), /2 days/);
  assert.match(await act('click "Shipping"'), /expanded[^]*Ships in 2 days/);
});

test('text and links inside a drawing are read', async () => {
  assert.match(await open('/svg', '<svg width="300" height="100"><text x="10" y="40">Revenue 42</text><a href="/q3"><text x="10" y="80">Third quarter</text></a></svg>'), /Revenue 42[^]*link "Third quarter"/);
});

test('a menu opens on hover and its items can be clicked by name', async () => {
  await open('/menu', '<style>ul ul{display:none}li:hover ul{display:block}</style><ul style="margin-top:400px"><li>Products<ul><li onclick="o.textContent=\'Picked tents\'" style="cursor:pointer">Tents</li></ul></li></ul><p id="o"></p>');
  assert.match(await act('hover "Products"'), /Tents/);
  assert.match(await act('hover "Products"\nclick "Tents"'), /Picked tents/);
});

test('a hover right after opening a page is felt, also after the page rewrote itself', async () => {
  for (let i = 0; i < 12; i++) {
    // Chrome keeps the pointer where it was, so every page has its text in another place.
    const html = `<style>b{display:none}p:hover b{display:inline}</style><p style="margin-top:${40 + i % 6 * 90}px">Prices <b>from 9</b></p>`;
    const before = await open('/hover' + i, i % 2 ? html : `<p>Old</p><script>onload=()=>{document.open();document.write(${JSON.stringify('<!doctype html>' + html)});document.close()}</script>`);
    assert.doesNotMatch(before, /from 9/); assert.match(await act('hover "Prices"'), /^Done\.\n[^]*from 9/);
  }
});

test('scrolling moves the list when the page itself cannot scroll', async () => {
  await open('/inner', `<body style="margin:0;overflow:hidden"><div style="height:200px;overflow:auto">${Array.from({ length: 300 }, (_, i) => `<p>Row ${i}</p>`).join('')}</div>`);
  await act('scroll bottom'); assert.match((await turbotab.call('look')).text, /Row 299/);
  assert.match(await act('scroll bottom'), /cannot scroll further/);
});

test('keys, hover and reload reach the page', async () => {
  site.pages['/keys'] = (req, res) => res.writeHead(200, { 'content-type': 'text/html' }).end(`<p>Visit ${site.hits.filter(h => h === '/keys').length}</p><input id="i"><p id="o"></p><script>i.onkeydown=e=>o.textContent='Pressed '+e.key+(e.ctrlKey?' with control':'');i.onmouseenter=()=>o.textContent='Hovered'</script>`);
  const first = await open('/keys'); const field = first.match(/\[(\d+) textbox/)[1];
  assert.match(await act(`hover ${field}`), /Hovered/);
  assert.match(await act(`click ${field}\npress ArrowDown`), /Pressed ArrowDown/);
  assert.match(await act('press Control+k'), /Pressed k with control/);
  assert.match(await act('reload'), /Visit 2/);
});

test('a text area takes line breaks and a path keeps its backslashes', async () => {
  await open('/note', '<label>Note <textarea id="t"></textarea></label><label>Path <input id="p"></label><button onclick="o.textContent=JSON.stringify([t.value,p.value])">Show</button><p id="o"></p>');
  assert.match(await act('type "Note" one\\ntwo C:\\\\new\ntype "Path" C:\\new\\data\nclick "Show"'), /\["one\\ntwo C:\\\\new","C:\\\\new\\\\data"\]/);
});

test('a name works as it is shown, with quotes and when it was cut', async () => {
  const long = 'Subscribe to ' + 'very '.repeat(50) + 'long news';
  const page = await open('/names', `<button onclick="this.textContent='Pipe added'">Add 12" pipe</button><button aria-label="${long}" onclick="this.ariaLabel='Subscribed'">✉</button>`);
  const [pipe, news] = [...page.matchAll(/button "([^"]+)"/g)].map(m => m[1]); assert.ok(news.endsWith('…'));
  assert.match(await act(`click "${pipe}"\nclick "${news}"`), /Pipe added[^]*Subscribed/);
});

test('errors and files that are not pages are named', async () => {
  assert.match(turboTabsOwnWords(await open('/missing')), /HTTP 404/);
  site.pages['/empty'] = (req, res) => res.writeHead(500).end(); assert.match(await open('/empty'), /HTTP 500 and no page/);
  assert.doesNotMatch(await open('/ok', 'fine'), /HTTP/);
});

test('a slow answer from the site is waited for, and named when it takes too long', async () => {
  site.pages['/slow'] = (req, res) => setTimeout(() => res.end('Slow data'), 1200); site.pages['/never'] = () => {};
  const load = path => `<p id="o">Waiting</p><script>fetch('${path}').then(r=>r.text()).then(t=>o.textContent=t)</script>`;
  assert.match(await open('/a', load('/slow')), /Slow data/);
  assert.match(turboTabsOwnWords(await open('/b', load('/never'))), /1 request is still running/);
});

// What a site built with Next.js does. The page loads the pages behind its links ahead, and a click waits for that answer.
const aheadPage = (path, header = 'Next-Router-Prefetch', value = '1') => `<!doctype html><h1>First page</h1><a href="/second">Second</a><button onclick="this.textContent='Dark'">Light</button><script>
  const ahead = fetch('${path}', { headers: { '${header}': '${value}' } }).then(r => r.text());
  document.querySelector('a').onclick = async e => { e.preventDefault(); const text = await ahead; history.pushState({}, '', '/second'); document.querySelector('h1').textContent = text; };</script>`;

test('open does not wait for pages that a page loads ahead, also when they moved', async () => {
  site.pages['/ahead'] = async (req, res) => { await sleep(1500); res.writeHead(200).end('Second page'); };
  site.pages['/moved'] = (req, res) => { res.writeHead(307, { location: '/ahead' }).end(); };
  for (const page of [['/ahead'], ['/moved'], ['/ahead', 'Purpose', 'prefetch']]) { const start = performance.now(), text = await open('/first', aheadPage(...page)); assert.match(text, /# First page/); assert.ok(performance.now() - start < 1200, `${page} took ${performance.now() - start} ms`); }
});

test('a click waits for the page that was loaded ahead for it', async () => {
  site.pages['/ahead'] = async (req, res) => { await sleep(1500); res.writeHead(200).end('Second page'); };
  await open('/first', aheadPage('/ahead')); assert.match(await act('click "Second"'), /# Second page/);
  assert.match((await turbotab.call('act', { steps: `open ${site.url}/first\nclick "Second"` })).text, /# Second page/, 'also in the same call');
});

test('a click that changes nothing says that a page loaded ahead is still on its way, however old the request is', async () => {
  site.pages['/ahead'] = () => {}; await open('/first', aheadPage('/ahead')); const waiting = /1 request is still running[^]*Nothing visible changed/;
  assert.match(await act('click "Second"'), waiting);
  const start = performance.now(), changed = await act('click "Light"'); assert.match(changed, /button "Dark"/); assert.doesNotMatch(changed, /still running/, 'a click that worked needs no hint');
  assert.match(await act('click "Second"'), waiting); assert.ok(performance.now() - start < 1000, `an old request is not waited for again, took ${performance.now() - start} ms`);
});

test('an empty page that checks the browser is waited for until the real page loads', async () => {
  const check = `<script>setTimeout(()=>{document.cookie='checked=1';location.reload()},1500)</script>`;
  site.pages['/shop'] = (req, res) => res.writeHead(/checked=1/.test(req.headers.cookie ?? '') ? 200 : 202, { 'content-type': 'text/html' }).end(/checked=1/.test(req.headers.cookie ?? '') ? '<h1>The real shop</h1>' : check);
  assert.match(await open('/shop'), /The real shop/);
  const t = performance.now(); assert.match(turboTabsOwnWords(await open('/empty', '<script>1</script>')), /the page is still blank/); assert.ok(performance.now() - t < 4500);
  const later = performance.now(); assert.doesNotMatch(turboTabsOwnWords((await turbotab.call('act', { steps: 'press Enter' })).text), /blank/); assert.ok(performance.now() - later < 1000);
});

test('typing by a name that a field and its button share picks the field', async () => {
  await open('/search', '<form onsubmit="o.textContent=\'Found \'+q.value;return false"><input id="q" aria-label="Search"><button>Search</button></form><p id="o"></p>');
  assert.match((await turbotab.call('act', { steps: 'type "Search" cats\npress Enter' })).text, /Found cats/);
});

test('a page with a web worker is not slowed down', async () => {
  site.pages['/w.js'] = 'postMessage(1)';
  await open('/worker', '<p>Ready</p><script>new Worker("/w.js");new Worker(URL.createObjectURL(new Blob(["1"])))</script>');
  const t = performance.now(); assert.match(await open('/worker'), /Ready/); assert.ok(performance.now() - t < 1000);
});

test('removing one frame leaves the others usable', async () => {
  site.pages['/ad'] = '<p>Advert</p>'; site.pages['/pay'] = '<button onclick="this.textContent=\'Paid\'">Pay</button>';
  await open('/frames', `<iframe id="ad" src="${site.otherUrl}/ad" height="60"></iframe><iframe src="${site.otherUrl}/pay" height="60"></iframe><button onclick="ad.remove()">Close advert</button>`);
  await sleep(300); assert.match((await turbotab.call('look')).text, /Advert[^]*"Pay"/);
  assert.match(await act('click "Close advert"\nclick "Pay"'), /Paid/);
});

test('a frame that is removed while it loads holds up nothing', async () => {
  // Advertising scripts do this. One frame is gone before its site answers, the other one right after the answer began.
  site.pages['/late'] = (req, res) => { setTimeout(() => res.writeHead(200, { 'content-type': 'text/html' }).end('late'), 4000); };
  site.pages['/long'] = (req, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.write('<p>part'); const t = setTimeout(() => res.end(), 4000); res.on('close', () => clearTimeout(t)); };
  site.pages['/brief'] = '<h1>Shop</h1><button onclick="add(100)">Again</button><script>const add = ms => { for (const src of ["/late", "/long"]) { const f = document.createElement("iframe"); f.src = src; document.body.append(f); setTimeout(() => f.remove(), ms); } }; add(0); add(30);</script>';
  let started = Date.now(); const text = await open('/brief', site.pages['/brief']); assert.match(text, /Shop/); assert.doesNotMatch(text, /still running|still loading/); assert.ok(Date.now() - started < 2000, 'open took ' + (Date.now() - started) + ' ms');
  started = Date.now(); assert.doesNotMatch(await act('click "Again"'), /still running|still loading/); assert.ok(Date.now() - started < 2000, 'the click took ' + (Date.now() - started) + ' ms');
});

test('frames beyond the twelfth are counted, not dropped in silence', async () => {
  site.pages['/f'] = 'Small frame';
  await open('/many', Array.from({ length: 15 }, () => `<iframe src="${site.otherUrl}/f" width="80" height="40"></iframe>`).join(''));
  await sleep(500); const text = (await turbotab.call('look')).text;
  assert.equal(text.match(/Small frame/g).length, 12); assert.match(turboTabsOwnWords(text), /more than 12 frames/);
});

test('a popup that closes itself hands back to the page that opened it', async () => {
  site.pages['/pop'] = '<p>Signing in</p><script>setTimeout(()=>{opener.o.textContent="Welcome back";window.close()},700)</script>';
  await open('/opener', '<button onclick="window.open(\'/pop\')">Sign in</button><p id="o"></p>');
  assert.match(await act('click "Sign in"\nwait Welcome back'), /^Done\.[^]*Welcome back/);
});

test('looking at the whole page does not disturb the next list of changes', async () => {
  await open('/long', `<button onclick="o.textContent='Counted'">Go</button><p id="o"></p>${Array.from({ length: 400 }, (_, i) => `<p>line ${i}</p>`).join('')}`);
  assert.match((await turbotab.call('look', { all: true })).text, /line 399/);
  assert.doesNotMatch(await act('click "Go"'), /lines are gone/);
});

test('a wait that fails leaves the page running', async () => {
  await open('/clock', '<button onclick="o.textContent=\'Still alive\'">Check</button><p id="o"></p><script>let n=0;setInterval(()=>document.title=++n,100)</script>');
  assert.match(await act('wait Never shown'), /did not appear within 15 seconds/);
  assert.match(await act('click "Check"'), /Still alive/);
});

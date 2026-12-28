// A click in a frame has to pass everything the pages around the frame do to it, or not happen at all.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startTurboTab } from '../bench/turbotab_client.mjs';
import { startScriptedSite, sleep } from './scripted_site.mjs';

let site, turbotab;
before(async () => { site = await startScriptedSite(); turbotab = startTurboTab(['--allow-private', '127.0.0.1', '--allow-private', 'localhost']); });
after(async () => { await turbotab.stop(); site.close(); });
const act = async steps => (await turbotab.call('act', { steps })).text;
// Opens a page with `frame(origin)` in it, once with a frame of the same origin and once with one of another site.
const forBothOrigins = async (html, body) => {
  for (const origin of ['', site.otherUrl]) {
    site.pages['/outer'] = '<!doctype html>' + html(origin);
    await turbotab.call('open', { url: site.url + '/outer' }); await sleep(150); await turbotab.call('look');
    await body(origin);
  }
};

test('a click never lands on what covers a frame', async () => {
  site.pages['/draft'] = `<style>body{margin:0}</style><button style="width:200px;height:60px" onclick="this.textContent='saved'">Save draft</button>`;
  await forBothOrigins(origin => `<body style="margin:0"><iframe src="${origin}/draft" style="border:0;width:400px;height:200px"></iframe><div style="position:fixed;left:0;top:0;width:400px;height:200px;background:#fff"><button style="width:200px;height:60px" onclick="o.textContent='PURCHASED'">Buy now</button></div><p id="o"></p>`, async origin => {
    const text = await act('click "Save draft"'); assert.match(text, /covered by[^]*Buy now/, origin); assert.doesNotMatch(text, /PURCHASED|saved/);
  });
});

test('a click in a turned or stretched frame hits its button or nothing', async () => {
  site.pages['/halves'] = `<style>body{margin:0}button{display:block;width:100vw;height:50vh}</style><button onclick="o('CANCELLED')">Cancel</button><button onclick="o('DELETED')">Delete account</button><script>const o=t=>document.body.innerHTML='<p>'+t+'</p>'</script>`;
  for (const [style, works] of [['transform:rotate(180deg)', false], ['transform:scaleY(-1)', false], ['rotate:8deg', false], ['transform:scale(1,1.8);transform-origin:0 0', true], ['transform:scaleY(.5);transform-origin:0 0', true]])
    await forBothOrigins(origin => `<iframe src="${origin}/halves" style="border:0;width:300px;height:200px;${style}"></iframe>`, async origin => {
      const text = await act('click "Cancel"'); assert.doesNotMatch(text, /DELETED/, style + origin);
      if (works) assert.match(text, /CANCELLED/, style + origin);
    });
});

test('a control in a frame below the screen is scrolled to', async () => {
  site.pages['/form'] = `<style>body{margin:0}button{height:40px}</style><input placeholder="Email"><button onclick="this.textContent='SENT'">Subscribe</button>`;
  await forBothOrigins(origin => `<div style="height:3000px">Article</div><iframe src="${origin}/form" style="border:0;width:400px;height:60px"></iframe><div style="height:1000px"></div>`, async origin => {
    assert.match(await act('click "Subscribe"'), /SENT/, origin);
  });
});

test('a control deep in a tall frame is scrolled to', async () => {
  site.pages['/tall'] = '<style>body{margin:0}</style>' + Array.from({ length: 80 }, (_, i) => `<button style="display:block;height:40px" onclick="this.textContent+=' HIT'">Item ${i}</button>`).join('');
  await forBothOrigins(origin => `<iframe src="${origin}/tall" style="border:0;width:400px;height:3300px"></iframe>`, async origin => {
    for (const i of [70, 3, 41]) { await act(`click "Item ${i}"`); assert.match((await turbotab.call('look', { find: `Item ${i}` })).text, new RegExp(`Item ${i} HIT`), origin); }
  });
});

test('one name in two frames is reported, not guessed', async () => {
  site.pages['/item'] = `<button onclick="this.textContent='removed'">Remove</button>`;
  await forBothOrigins(origin => `<h3>A</h3><iframe src="${origin}/item" height="60"></iframe><h3>B</h3><iframe src="${origin}/item" height="60"></iframe>`, async origin => {
    assert.match(await act('click "Remove"'), /matches 2 places/, origin);
  });
});

test('plain text in a frame can be named when the page around it has no such text', async () => {
  // Only a script listens here, so the text is no control and has no number.
  const tile = said => `<div id="t" style="width:200px;height:40px">Tile</div><script>t.addEventListener('click',()=>{t.textContent='${said}'})</script>`, frame = origin => `<iframe src="${origin}/tile" width="300" height="80"></iframe>`; site.pages['/tile'] = tile('OPENED');
  await forBothOrigins(origin => `${frame(origin)}<iframe src="${origin}/tile" style="visibility:hidden"></iframe>`, async origin => assert.match(await act('click "Tile"'), /OPENED/, origin));
  await forBothOrigins(origin => tile('OUTER') + frame(origin), async origin => assert.match(await act('click "Tile"'), /OUTER/, origin));
  await forBothOrigins(origin => frame(origin) + frame(origin), async origin => assert.match(await act('click "Tile"'), /matches 2 places/, origin));
});

test('a control in a frame inside another frame counts once', async () => {
  site.pages['/inner'] = `<button onclick="this.textContent='JOINED'">Subscribe</button>`;
  for (const [middle, inner] of [['', ''], ['', site.otherUrl], [site.otherUrl, ''], [site.otherUrl, site.url]]) {
    site.pages['/middle'] = `<p>middle</p><iframe src="${inner}/inner"></iframe>`; site.pages['/outer'] = `<!doctype html><iframe src="${middle}/middle" height="300"></iframe>`;
    await turbotab.call('open', { url: site.url + '/outer' }); await sleep(200); await turbotab.call('look');
    assert.match(await act('click "Subscribe"'), /JOINED/, middle + ' ' + inner);
  }
});

test('a step in a frame waits for the timers and requests it starts', async () => {
  site.pages['/slow'] = (req, res) => setTimeout(() => res.writeHead(200).end('ok'), 700);
  site.pages['/timer'] = `<button onclick="setTimeout(()=>o.textContent='Order placed',400)">Buy</button><button onclick="fetch('/slow').then(()=>o.textContent='Order sent')">Send</button><p id=o>idle</p>`;
  await forBothOrigins(origin => `<h1>Shop</h1><iframe src="${origin}/timer"></iframe>`, async origin => {
    assert.match(await act('click "Buy"'), /Order placed/, origin); assert.match(await act('click "Send"'), /Order sent/, origin);
  });
});

test('a frame that a step adds can be used by the next step', async () => {
  const other = await startScriptedSite();
  try {
    other.pages['/pay'] = `<button onclick="this.textContent='PAID'">Pay now</button><p>Secure checkout</p>`;
    site.pages['/shop'] = `<!doctype html><button onclick="const f=document.createElement('iframe');f.src='${other.url}/pay';document.body.append(f)">Open checkout</button>`;
    for (const then of ['click "Pay now"', 'wait Secure checkout\nclick "Pay now"']) {
      await turbotab.call('open', { url: site.url + '/shop' }); const started = Date.now();
      assert.match(await act('click "Open checkout"\n' + then), /PAID/, then); assert.ok(Date.now() - started < 3000, then);
    }
  } finally { other.close(); }
});

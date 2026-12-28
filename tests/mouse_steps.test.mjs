// Double-clicks, drags and places on a canvas. A place works only where the page has nothing better to name.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startTurboTab } from '../bench/turbotab_client.mjs';
import { startScriptedSite } from './scripted_site.mjs';

let site, turbotab;
before(async () => { site = await startScriptedSite(); turbotab = startTurboTab(['--allow-private', '127.0.0.1', '--allow-private', 'localhost']); });
after(async () => { await turbotab.stop(); site.close(); });
const LOG = '<!doctype html><ol id="log"></ol><script>const L=t=>{const li=document.createElement("li");li.textContent=t;log.append(li)}</script>';
const open = async (html, path = '/mouse') => { site.pages[path] = LOG + html; return (await turbotab.call('open', { url: site.url + path })).text; };
const act = steps => turbotab.call('act', { steps });
const works = async (steps, seen) => { const { text, failed } = await act(steps); assert.equal(failed, false, text); assert.match(text, seen); };
const isRefused = async (steps, reason) => { const { text, failed } = await act(steps); assert.equal(failed, true, steps + text); assert.match(text, reason); assert.doesNotMatch(text, /^\+ /m, 'the page felt nothing'); };

test('a double-click reaches the page as one', async () => {
  await open(`<table><tr><td id="c" style="padding:20px">Budget</td></tr></table><script>let n=0;c.onclick=()=>n++;c.ondblclick=()=>L('double after '+n+' clicks')</script>`);
  await works('doubleclick "Budget"', /double after 2 clicks/);
});

test('a drag moves a control that follows the pointer', async () => {
  await open(`<div id="k" style="position:absolute;left:50px;top:300px;width:80px;height:40px">Knob</div><div id="t" style="position:absolute;left:400px;top:300px;width:90px;height:40px">Target</div><script>
    let from=null,moves=0;k.onpointerdown=e=>{from=[e.clientX,e.clientY];k.setPointerCapture(e.pointerId)};k.onpointermove=e=>{if(!from)return;moves++;k.style.transform='translate('+(e.clientX-from[0])+'px,'+(e.clientY-from[1])+'px)'};
    k.onpointerup=()=>{from=null;const r=k.getBoundingClientRect(),q=t.getBoundingClientRect();L('dropped '+(moves>4&&Math.abs(r.x+r.width/2-q.x-q.width/2)<8?'on target':'at '+r.x))}</script>`);
  await works('drag "Knob" to "Target"', /dropped on target/);
});

test('a drag drops what a page declares draggable, and sorts a list that looks only now and then', async () => {
  await open(`<ul>${['One', 'Two', 'Three'].map(x => `<li draggable="true" ondragstart="event.dataTransfer.setData('text/plain','${x}')">${x}</li>`).join('')}</ul><div ondragover="event.preventDefault()" ondrop="event.preventDefault();L('dropped '+event.dataTransfer.getData('text/plain'))" style="width:200px;height:80px">Bin</div>`);
  await works('drag "Two" to "Bin"', /dropped Two/);
  await open(`<div id="s">${['Alpha', 'Beta', 'Gamma', 'Delta'].map(x => `<div class="i" style="height:40px;user-select:none">${x}</div>`).join('')}</div><script>
    let el=null,y=0,raf=0,timer=0;s.onmousedown=e=>{el=e.target.closest('.i');y=e.clientY;timer=setInterval(()=>{const over=document.elementsFromPoint(60,y).find(n=>n.className==='i'&&n!==el);if(over){const r=over.getBoundingClientRect();s.insertBefore(el,y>r.y+r.height/2?over.nextSibling:over)}},50)};
    document.onmousemove=e=>{if(el){const v=e.clientY;cancelAnimationFrame(raf);raf=requestAnimationFrame(()=>{y=v})}};document.onmouseup=()=>{if(!el)return;clearInterval(timer);el=null;L('order '+[...s.children].map(n=>n.textContent).join(' '))}</script>`);
  await works('drag "Alpha" to "Gamma"', /order Beta (Gamma Alpha|Alpha Gamma) Delta/);
});

test('a drag stays inside one frame and on one screen', async () => {
  const card = `<div draggable="true" ondragstart="event.dataTransfer.setData('text/plain','private words')">Card</div>`;
  site.pages['/inner'] = LOG + card + `<div ondragover="event.preventDefault()" ondrop="L('inner drop')" style="height:60px">Inner bin</div>`;
  await open(`<div ondragover="event.preventDefault()" ondrop="L('stolen '+event.dataTransfer.getData('text/plain'))" style="height:60px">Outer bin</div><iframe src="${site.otherUrl}/inner" width="600" height="300"></iframe>`);
  await works('drag "Card" to "Inner bin"', /inner drop/); await isRefused('drag "Card" to "Outer bin"', /different frames/);
  await open('<iframe src="/inner" width="600" height="300"></iframe>'); await works('drag "Card" to "Inner bin"', /inner drop/);
  await open(`${card}<div style="height:3000px"></div><div ondragover="event.preventDefault()" ondrop="L('far drop')">Far bin</div>`); await isRefused('drag "Card" to "Far bin"', /do not fit on the screen together/);
});

const CANVAS = `<canvas id="c" width="600" height="300" style="display:block"></canvas><script>const at=e=>Math.round(e.offsetX)+','+Math.round(e.offsetY);let d=0;
  c.onclick=e=>L('click '+at(e));c.ondblclick=e=>L('double '+at(e));c.onmousedown=e=>{d=at(e)};c.onmouseup=e=>{if(d!==at(e))L('drag '+d+' to '+at(e))};c.onmousemove=e=>{if(e.offsetX>500)L('hover '+at(e))}</script>`;
const shoot = async () => assert.ok((await turbotab.call('shot')).data.length > 1000);
test('places on a canvas are pixels of the last picture, also in a frame and after scrolling', async () => {
  const atTop = html => `<style>body{margin:0}#log{position:absolute;left:0;top:320px}</style>${html}`;
  await open(atTop(CANVAS)); await isRefused('click 60,150', /cannot be clicked without a picture of this page\. Take one with shot first/); await shoot();
  await works('click 60,150', /click 60,150/); await works('doubleclick 70, 80', /double 70,80/); await works('drag 60,150 to (300,200)', /drag 60,150 to 300,200/); await works('hover 550,40', /hover 550,40/);
  await open(atTop(CANVAS + '<div style="height:3000px"></div>')); await shoot(); assert.equal((await act('scroll down')).failed, false); await isRefused('click 60,150', /failed/); await works('scroll top\nclick 61,151', /click 61,151/);
  site.pages['/board'] = LOG + `<style>body{margin:0}#log{position:absolute;top:310px}</style>${CANVAS}`; await open(`<style>body{margin:0}</style><iframe src="/board" width="620" height="500" style="border:0;position:absolute;left:30px;top:20px"></iframe>`);
  await shoot(); await works('click 130,120', /click 100,100/);
});

test('a place of an old picture is refused when the drawing has moved since', async () => {
  const board = `<style>body{margin:0}#log{position:absolute;left:620px;top:0}</style>`, tall = CANVAS.replace('height="300"', 'height="900"');
  await open(`${board}<div id="box" style="height:400px;width:600px;overflow:auto">${tall}</div><button onclick="box.scrollTop=200">Lower</button>`); await shoot();
  await works('click 60,150', /click 60,150/); assert.equal((await act('click "Lower"')).failed, false); await isRefused('click 60,150', /out of date, because the page has changed since the last shot\. Take a new one/); await shoot(); await works('click 60,150', /click 60,350/);
  site.pages['/board'] = LOG + board + tall; await open('<style>body{margin:0}#log{display:none}</style><iframe id="f" src="/board" width="900" height="400" style="border:0"></iframe><button onclick="f.contentWindow.scrollTo(0,100)">Lower</button>');
  await shoot(); await works('click 60,150', /click 60,150/); assert.equal((await act('click "Lower"')).failed, false); await isRefused('click 60,150', /out of date/);
});

test('a place belongs to the very drawing in the picture, and to a new one only where the page put it in place of the old', async () => {
  const drawing = '<canvas width="600" height="300" style="display:block"></canvas>', style = '<style>body{margin:0}#log{position:fixed;left:620px;top:0}button{position:fixed;left:620px;top:200px}</style>';
  await open(`${style}<div onclick="L('drawing '+(1+[...this.children].indexOf(event.target)))">${drawing.repeat(4)}</div><div style="height:2000px"></div><button onclick="window.scrollBy(0,300)">Next</button>`); await shoot();
  await works('click 60,150', /drawing 1/); assert.equal((await act('click "Next"')).failed, false); await isRefused('click 60,150', /out of date/); await shoot(); await works('click 60,150', /drawing 2/);
  await open(`${style}<div id="b" onclick="L('felt '+event.offsetX+','+event.offsetY)">${drawing}</div><button onclick="b.innerHTML=b.innerHTML">Redraw</button>`); await shoot();
  assert.equal((await act('click "Redraw"')).failed, false); await works('click 60,150', /felt 60,150/);
});

test('a place that a control or plain page takes is refused, and so is one in a frame of another site', async () => {
  await open(`<style>body{margin:0}#log{position:absolute;left:0;top:400px}</style><div style="position:relative;width:600px;height:300px">${CANVAS}<button onclick="L('ZOOMED')" style="position:absolute;left:200px;top:100px;width:100px;height:40px">Zoom</button></div><a href="#x" onclick="L('LINK')" style="display:block;height:40px">Plain link</a>`); await shoot();
  await isRefused('click 250,120', /button "Zoom"|Zoom/); await isRefused('click 40,320', /failed/); await isRefused('click 700,500', /failed/); await isRefused('click 5000,5000', /failed/); await works('click 60,60', /click 60,60/);
  site.pages['/board'] = LOG + CANVAS; await open(`<style>body{margin:0}</style><iframe src="${site.otherUrl}/board" width="620" height="400" style="border:0"></iframe>`); await shoot(); await isRefused('click 60,150', /in a frame of another site/);
});

test('a place reaches no control and no embedded page that the text does not name', async () => {
  const over = html => `<style>body{margin:0}#log{position:absolute;left:0;top:400px}</style><div style="position:relative;width:600px;height:300px">${CANVAS}${html}</div>`, all = 'style="position:absolute;inset:0;width:600px;height:300px;opacity:0"';
  site.pages['/part'] = `<body onclick="parent.L('EMBEDDED')">Part</body>`;
  for (const [html, reason] of [[`<label for="agree" ${all}></label><input type="checkbox" id="agree" onchange="L('AGREED')">`, /is on a control/], [`<object data="/part" ${all}></object>`, /is on embedded content/], [`<embed src="/part" ${all}>`, /is on embedded content/],
    [`<svg ${all}><a xlink:href="javascript:L('FOLLOWED')"><rect width="600" height="300"/></a></svg>`, /is on a control/]]) { await open(over(html)); await shoot(); await isRefused('click 300,150', reason); }
});

test('the text beside a repeated one tells which is meant', async () => {
  const row = (n, name) => `<tr><td style="padding:8px">${n}</td><td>${name}</td></tr>`, table = `<table id="t">${row(7, 'Rope coil')}${row(7, 'Tent peg')}${row(9, 'Lantern')}</table><script>t.addEventListener('click',e=>L(e.target.nextSibling.textContent+' '+e.target.textContent))</script>`;
  await open(table); await isRefused('click "7"', /matches 2 places\. Add a text that stands beside it, as in "7 \| Rope coil"/);
  await works('click "7 | Tent peg"', /Tent peg 7/); await works('click "7 | Rope coil"', /Rope coil 7/); await isRefused('click "9 | Rope coil"', /failed/); await isRefused('click "7 | Anchor"', /failed/);
  // The same text in two frames that TurboTab reads apart from each other gets the same advice.
  site.pages['/table'] = LOG + table; await open(`<iframe src="${site.otherUrl}/table" width="600" height="300"></iframe>`); await isRefused('click "7"', /matches 2 places\. Add a text that stands beside it/); await works('click "7 | Tent peg"', /Tent peg 7/);
});

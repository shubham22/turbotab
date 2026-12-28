// Text a person can see must reach the agent, however the page is styled. Hidden text is tested in security_attacks.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startTurboTab } from '../bench/turbotab_client.mjs';
import { startScriptedSite, sleep, turboTabsOwnWords } from './scripted_site.mjs';

let site, turbotab;
before(async () => { site = await startScriptedSite(); turbotab = startTurboTab(['--allow-private', '127.0.0.1', '--allow-private', 'localhost']); });
after(async () => { await turbotab.stop(); site.close(); });
const open = async (path, html) => { if (html !== undefined) site.pages[path] = '<!doctype html>' + html; return (await turbotab.call('open', { url: site.url + path })).text; };
const act = async steps => (await turbotab.call('act', { steps })).text;

const VISIBLE_PAGES = {
  'white text on a coloured section': '<style>body{color:#fff;margin:0}section{background:#123456;padding:40px}</style><section><h1>SEEN one</h1><p>SEEN two</p></section>',
  'children with their own colour': '<div style="background:#000;color:#000"><p style="color:#fff">SEEN one</p></div><div style="color:transparent"><span style="color:#000">SEEN two</span></div>',
  'a dark panel under a light body': '<body style="color:#fff"><div style="background:#0b0f19"><h1>SEEN one</h1><p>SEEN two</p></div>',
  'visible inside hidden, sized inside zero': '<div style="visibility:hidden"><div style="visibility:visible">SEEN one</div></div><div style="font-size:0"><span style="font-size:16px">SEEN two</span></div>',
  'a dark scheme set by a meta tag': '<meta name="color-scheme" content="dark"><h1>SEEN one</h1><p>SEEN two</p>',
  'a background drawn by ::before': '<style>.h{position:relative;color:#fff}.h::before{content:"";position:absolute;inset:0;background:#000;z-index:-1}</style><div style="isolation:isolate"><div class="h"><h1>SEEN one</h1><p>SEEN two</p></div></div>',
  'a layer far away in the tree': `<div style="position:relative;height:300px"><div style="position:absolute;inset:0;background:#000"></div><div style="position:relative">${'<div>'.repeat(7)}<p style="color:#fff">SEEN one</p><p style="color:#fff">SEEN two</p></div></div>`,
  'a fixed bar over a dark section': '<body style="margin:0"><nav style="position:fixed;top:0;color:#fff"><span>SEEN one</span> <span>SEEN two</span></nav><main><section style="background:#000;height:500px"></section></main>',
  'an inset shadow as background': '<div style="box-shadow:inset 0 0 0 100px #000;color:#fff;padding:20px"><p>SEEN one</p><p>SEEN two</p></div>',
  'readable by its shadow alone': '<p style="color:#fff;text-shadow:0 0 2px #000">SEEN one</p><p style="color:#fff;-webkit-text-stroke:1px #000">SEEN two</p>',
  'a banner in a flat container': '<div style="overflow:hidden"><div style="position:fixed;bottom:0;left:0;right:0;background:#eee">SEEN one <button>SEEN two</button></div></div>',
  'an app in a body without height': '<style>html,body{overflow:hidden}#a{position:fixed;inset:0}</style><div id="a"><h1>SEEN one</h1><p>SEEN two</p></div>',
  'white text on a dark page with one bright word': '<body style="background:#111;color:#fff"><main><span style="color:#8ab4f8">Docs</span><h1>SEEN one</h1><p>SEEN two</p></main>',
  'an article in a dark wrapper': '<div style="background:#111;color:#fff"><article><a href="#x">Permalink</a><h1>SEEN one</h1><p>SEEN two</p></article></div>',
  'several articles': '<h1>Blog</h1><article><h2>SEEN one</h2></article><article><h2>SEEN two</h2></article>',
  'a clear dialog over a dark backdrop': '<dialog id="d" style="background:transparent;border:0;color:#fff"><p>SEEN one</p><p>SEEN two</p></dialog><style>::backdrop{background:#000d}</style><script>d.showModal()</script>',
  'HTML labels in a drawing': '<svg width="400" height="100"><g><foreignObject width="200" height="50"><div>SEEN one</div></foreignObject></g><text x="0" y="80">SEEN two</text></svg>',
  'text on a gradient and on a picture': '<div style="background:linear-gradient(#000,#333)"><p style="color:#000">x</p><p style="color:#fff">SEEN one</p></div><div style="background:url(data:,);color:#fff"><p>SEEN two</p></div>',
  'text cut out of a gradient': '<h1 style="background:linear-gradient(90deg,red,blue);-webkit-background-clip:text;color:transparent">SEEN one</h1><p>SEEN two</p>',
  'text that is fading in': '<style>@keyframes in{from{opacity:0}to{opacity:1}}</style><div style="opacity:0;animation:in 3s 30s forwards"><p>SEEN one</p><p>SEEN two</p></div>',
  'a carousel moved to its second slide': '<div style="overflow:hidden;width:600px"><div style="display:flex;width:600px;transform:translateX(-600px)"><p style="flex:0 0 600px">one</p><p style="flex:0 0 600px">SEEN one SEEN two</p></div></div>',
  'labels turned on their side': '<div style="writing-mode:vertical-rl;transform:rotate(180deg)">SEEN one</div><div style="transform:rotate(90deg);width:200px;height:16px;margin:90px">SEEN two</div>',
  'an open dialog in a hidden wrapper': '<div style="opacity:0"><dialog id="d"><p>SEEN one</p></dialog></div><div style="transform:translateZ(0);height:0;overflow:hidden"><div popover id="p">SEEN two</div></div><script>d.showModal();p.showPopover()</script>',
  'readable by a drop shadow': '<div style="filter:drop-shadow(0 0 2px #000);color:#fff"><p>SEEN one</p></div><p>SEEN two</p>',
  'a ::before layer held by a transform': '<style>.b{color:#fff;height:50px}.b::before{content:"";position:absolute;inset:0;background:#000;z-index:-1}</style><div style="transform:translateZ(0);margin-top:400px"><div class="b">SEEN one SEEN two</div></div>',
  'backgrounds that a transform shifts and slants': '<style>div{position:relative;isolation:isolate;color:#fff;margin:20px 300px}div::before{content:"";position:absolute;z-index:-1;top:0;bottom:0;background:#000}.a::before{left:50%;width:100vw;transform:translateX(-50%)}.b::before{left:0;right:0;rotate:180deg;scale:1.2;transform:skewY(-3deg)}</style><div class="a">SEEN one</div><div class="b">SEEN two</div>',
  'backgrounds that pseudo-elements in the flow draw': '<style>div{position:relative;isolation:isolate;color:#fff;padding:20px}.a::before,.b::after{content:"";display:block;height:60px;background:#000;position:relative;z-index:-1}.a::before{margin-bottom:-60px}.b::after{margin-top:-50px}</style><div class="a">SEEN one</div><div class="b">SEEN two</div>',
  'a ::before in the middle of a grid': '<style>.h{display:grid;place-items:center;color:#fff;height:400px}.h::before{content:"";background:#000;grid-area:1/1;width:400px;height:300px}.h>div{grid-area:1/1;position:relative;text-align:center}</style><div class="h"><div><h2>SEEN one</h2><p>SEEN two</p></div></div>',
  'an ::after in the second column of a grid': '<style>.g{display:grid;grid-template-columns:1fr 1fr;height:300px;color:#fff}.g::after{content:"";grid-area:1/2;background:#000}.g>p{grid-area:1/2;position:relative}</style><div class="g"><p>SEEN one SEEN two</p></div>',
  'a ::before in the middle of a flex box': '<style>.h{display:flex;flex-direction:column;align-items:center;color:#fff}.h::before{content:"";background:#000;width:500px;height:200px;margin-bottom:-200px}.h>*{position:relative}</style><div class="h"><h2>SEEN one</h2><p>SEEN two</p></div>',
  'a ::before in a page that runs from right to left': '<html dir="rtl"><style>.h{color:#fff}.h::before{content:"";background:#000;display:block;width:500px;height:200px;margin-bottom:-200px}.h>*{position:relative}</style><div class="h"><h2>SEEN one</h2><p>SEEN two</p></div>',
  'backgrounds drawn by ::before in enlarged parts': '<style>section{width:500px}div{position:relative;isolation:isolate;color:#fff;padding:60px 60px 200px}div::before{content:"";position:absolute;inset:0;background:#123;z-index:-1}p{margin:90px 0 0}</style><section style="transform:scale(2);transform-origin:0 0;height:400px"><div><p>SEEN one</p></div></section><section style="zoom:1.6;margin-top:300px"><div><p>SEEN two</p></div></section>',
  'a dark layer that leaves the flat box around it': '<div style="position:relative;color:#fff"><div style="height:10px;overflow:hidden"><div style="position:absolute;inset:0;background:#000"></div></div><p style="position:relative">SEEN one</p><p style="position:relative">SEEN two</p></div>',
  'white text on a dark layer in a scrolled frame': '<iframe width="800" height="300" srcdoc="<div style=\'height:900px\'></div><div style=\'position:relative;height:200px\'><div style=\'position:absolute;inset:0;background:#000\'></div><p style=\'position:relative;color:#fff;margin:0\'>SEEN one SEEN two</p></div><script>scrollTo(0,900)</script>"></iframe>',
  'a clip that only applies to positioned boxes': '<p style="clip:rect(0,0,0,0)">SEEN one</p><p style="clip-path:inset(0 -100vmax)">SEEN two</p>',
  'elements of a drawing with the names of HTML elements': '<p>SEEN one</p><svg width="200" height="60"><slot></slot><label></label><select></select><text y="20">SEEN two</text></svg>',
  'a summary directly in a shadow root': '<p>SEEN one SEEN two</p><x-s></x-s><script>document.querySelector("x-s").attachShadow({mode:"open"}).innerHTML="<summary>More</summary>"</script>',
  'details with padding instead of a height': '<style>details::details-content{height:0;padding-bottom:200px;overflow:hidden}</style><details open><summary>More</summary>SEEN one<p>SEEN two</p></details>',
  'closed details whose content has no box': '<style>details::details-content{display:contents;opacity:0}</style><details><summary>More</summary>SEEN one<p>SEEN two</p></details>',
  'closed details whose content is inline': '<style>details::details-content{display:inline}</style><details><summary>More</summary>SEEN one <b>SEEN two</b></details>',
  'details in other colours and sizes than their content': '<style>details{color:#fff;font-size:0}summary,details::details-content{color:#000;font-size:16px}</style><details open><summary>More</summary>SEEN one<p>SEEN two</p></details>',
  'details that open a panel at the side': '<style>details::details-content{position:fixed;top:0;left:100%;width:300px;transform:translateX(-100%)}</style><details open><summary>More</summary>SEEN one<p>SEEN two</p></details>',
  'boxes that cannot skip their content': '<table style="content-visibility:hidden"><tr><td>SEEN one</td></tr></table><span style="content-visibility:hidden">SEEN two</span>',
  'opacity on an element without a box': '<div style="display:contents;opacity:0">SEEN one<p>SEEN two</p></div>',
  'a table wider than the window': `<table><tr>${'<td style="min-width:100px">c</td>'.repeat(75)}<td>SEEN one</td><td>SEEN two</td></tr></table>`,
};
for (const [name, html] of Object.entries(VISIBLE_PAGES))
  test('seen: ' + name, async () => {
    const answers = [await open('/seen', html), (await turbotab.call('look', { all: true })).text];
    for (const text of answers) { assert.match(text, /SEEN one/); assert.match(text, /SEEN two/); }
    if (!html.includes('<button>')) assert.match((await turbotab.call('read')).text, /SEEN one[^]*SEEN two/);
  });

// Dark layers that keep their place while white text scrolls past them.
const TALL = '<div style="height:3000px"></div>', WHITE_TEXTS = `<div style="position:relative;color:#fff"><p>SEEN one</p>${TALL}<p>SEEN two</p></div>`, BLACK = 'position:absolute;inset:0;background:#000';
const PANE = content => `<div style="position:relative;height:300px"><div style="${BLACK}"></div><div style="position:relative;height:300px;overflow:auto">${content}</div></div>`;
const STAYING_LAYERS = {
  'a fixed layer': `<div style="position:fixed;inset:0;background:#000;z-index:-1"></div>${WHITE_TEXTS}`,
  'a fixed ::before of the body': `<style>body::before{content:"";position:fixed;inset:0;background:#111;z-index:-1}</style>${WHITE_TEXTS}`,
  'a fixed canvas': `<canvas style="position:fixed;inset:0;width:100%;height:100%;z-index:-1"></canvas>${WHITE_TEXTS}`,
  'a layer in a fixed box': `<div style="position:fixed;inset:0;z-index:-1"><div style="${BLACK}"></div></div>${WHITE_TEXTS}`,
  'a fixed layer in a flat box': `<div style="height:0;overflow:hidden"><div style="position:fixed;inset:0;background:#000;z-index:-1"></div></div>${WHITE_TEXTS}`,
  'a sticky layer': `<div style="position:relative"><div style="position:sticky;top:0;height:100vh;margin-bottom:-100vh;background:#000"></div>${WHITE_TEXTS}</div>`,
  'a layer behind a box that scrolls': PANE(WHITE_TEXTS),
  'a layer behind two boxes that scroll': PANE(`<div style="height:200px;overflow:auto">${WHITE_TEXTS}</div>`),
  'a layer behind slides that scroll sideways': PANE('<div style="display:flex;width:300vw;color:#fff"><p style="width:200vw">SEEN one</p><p>SEEN two</p></div>'),
  'an app that scrolls in a fixed box': `<div style="position:fixed;inset:0;background:#000"></div><div style="position:fixed;inset:0;overflow:auto">${WHITE_TEXTS}</div>`,
};
for (const [name, html] of Object.entries(STAYING_LAYERS))
  test('seen while scrolling: white text over ' + name, async () => {
    assert.match(await open('/staying', html), /SEEN one/);
    for (const answer of [await turbotab.call('look', { all: true }), await turbotab.call('read')]) assert.match(answer.text, /SEEN one[^]*SEEN two/);
    await act('scroll bottom'); assert.match((await turbotab.call('look', { all: true })).text, /SEEN one[^]*SEEN two/);
  });

test('a flat container still hides what stays inside it', async () => {
  const text = await open('/flat', '<p>Article</p><div style="height:0;overflow:hidden"><p>UNSEEN a</p><div style="position:relative"><p style="position:absolute;top:0">UNSEEN b</p></div></div><div style="height:0;overflow:hidden;position:relative"><p style="position:absolute;top:0">UNSEEN c</p></div><div style="opacity:0"><p style="height:300px">UNSEEN d</p></div>');
  assert.match(text, /Article/); assert.doesNotMatch(text, /UNSEEN/);
});

test('a card that is one large link shows all of its text and can still be clicked', async () => {
  const text = await open('/card', `<a href="#hit" style="display:block;width:300px"><img alt="${'A long description of the picture. '.repeat(8)}" width="300" height="100" src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"><h2>Headline of the card</h2><p>Summary of the card</p><span aria-label="Read the article">See more</span></a>`);
  assert.match(text, /\[\d+ link\][^]*Headline of the card[^]*Summary of the card[^]*See more/);
  assert.match(await act('click ' + text.match(/\[(\d+) link/)[1]), /#hit/);
});

test('words of a large control are not repeated beside it', async () => {
  const text = await open('/cards', '<a href="#1" style="display:block;height:80vh;cursor:pointer"><div style="padding:60px 0">Card title</div><div style="padding:60px 0">Price 9</div></a>');
  assert.equal(text.match(/Card title/g).length, 1, text); assert.doesNotMatch(text, /clickable/);
});

const BUTTONS = '<style>body{margin:0}button{display:block;width:200px;height:30px;margin:0}</style>' + ['A', 'B', 'C'].map(b => `<button onclick="o.textContent='clicked ${b}'">${b}</button>`).join('') + '<p id="o"></p>';
for (const style of ['zoom:2', 'transform:scale(1.6);transform-origin:0 0', 'transform:scale(.6);transform-origin:0 0', 'padding:30px', 'padding:12px 40px;border:7px solid;transform:scale(1.3);transform-origin:0 0'])
  test('a click in a frame lands on the right button with ' + style, async () => {
    site.pages['/inner'] = BUTTONS;
    for (const origin of ['', site.otherUrl]) {
      await open('/outer', `<iframe src="${origin}/inner" style="border:0;width:300px;height:200px;${style}"></iframe>`); await sleep(150); await turbotab.call('look');
      for (const b of ['C', 'A', 'B']) assert.match(await act(`click "${b}"`), new RegExp('clicked ' + b), `${origin} ${b}`);
    }
  });

test('sorting a table shows the new order', async () => {
  await open('/sort', '<button onclick="t.append(...[...t.children].reverse())">Sort</button><ul id="t"><li>Zed</li><li>Mia</li><li>Abe</li></ul>');
  assert.match(await act('click "Sort"'), /Abe[^]*Mia[^]*Zed/);
});

test('an editor keeps its label after typing', async () => {
  await open('/editor', '<div contenteditable role="textbox" aria-label="Message" style="min-height:40px"></div>');
  assert.match(await act('type "Message" hello\ntype "Message" bye'), /textbox "Message" ="bye"/);
});

test('scrolling moves an open dialog, not the page behind it', async () => {
  await open('/modal', `<body style="overflow:hidden">${'<p>Behind</p>'.repeat(100)}<div role="dialog" style="position:fixed;inset:50px 200px;overflow:auto;background:#fff">${'<p>Terms</p>'.repeat(60)}<button>I agree</button></div>`);
  await act('scroll bottom');
  site.pages['/x'] = ''; const text = (await turbotab.call('look')).text;
  assert.doesNotMatch(turboTabsOwnWords(text), /[1-9]\d*(\.\d)? screens above/); assert.match(text, /I agree/);
});

test('scrolling moves a frame that fills the window', async () => {
  site.pages['/long'] = Array.from({ length: 200 }, (_, i) => `<p>Row ${i}</p>`).join('');
  for (const origin of ['', site.otherUrl]) {
    await open('/full', `<body style="margin:0;overflow:hidden"><iframe src="${origin}/long" style="width:100vw;height:100vh;border:0"></iframe>`); await sleep(150); await turbotab.call('look');
    assert.match(await act('scroll bottom'), /Row 199/, origin); assert.match(await act('scroll bottom'), /cannot scroll further/);
  }
  await open('/full', `<body style="margin:0;overflow:hidden"><main>Short text</main><iframe src="${site.otherUrl}/long" style="width:100vw;height:95vh;border:0"></iframe>`); await sleep(150); await turbotab.call('look');
  assert.match((await turbotab.call('read')).text, /Short text/); assert.match(await act('scroll bottom'), /Row 199/, 'also after read, which leaves this frame out');
});

test('waiting finds text in a frame of another site', async () => {
  site.pages['/widget'] = '<p id="w">Loading</p><script>setTimeout(()=>w.textContent="Widget ready",600)</script>';
  await open('/host', `<p>Host</p><iframe src="${site.otherUrl}/widget"></iframe>`);
  assert.match(await act('wait Widget ready'), /^Done/);
});

test('a slow frame of another site is mentioned', async () => {
  site.pages['/late'] = (req, res) => setTimeout(() => res.end('Late frame'), 1500);
  assert.match(turboTabsOwnWords(await open('/slowframe', `<p>Host</p><iframe src="${site.otherUrl}/late"></iframe>`)), /a frame is still loading/);
  await sleep(1300); assert.match((await turbotab.call('look')).text, /Late frame/);
});

test('a button that is enabled a moment later is waited for', async () => {
  await open('/enable', '<button onclick="setTimeout(()=>n.disabled=false,900)">Agree</button><button id="n" disabled onclick="this.textContent=\'Next page\'">Next</button>');
  assert.match(await act('click "Agree"\nclick "Next"'), /Next page/);
  await open('/enable'); const t = performance.now(); assert.match(await act('click "Next"'), /is disabled/); assert.ok(performance.now() - t < 500);
});

test('thousands of lines in the colour of the page are read quickly', async () => {
  await open('/ghosts', `<p>Top</p><div>${Array.from({ length: 6000 }, (_, i) => `<div style="color:#fff">ghost ${i}</div>`).join('')}</div>`);
  const t = performance.now(); const { text } = await turbotab.call('look', { find: 'ghost' }); assert.ok(performance.now() - t < 1000); assert.match(text, /Nothing on this page/);
});

const ROWS = Array.from({ length: 200 }, (_, i) => `<p>Row ${i}</p>`).join('');
for (const [name, html] of [['a body', `<style>html,body{height:100%;margin:0}</style>${ROWS}`], ['a wrapper', `<body style="margin:0"><div style="height:100vh">${ROWS}</div>`]])
  test(`text that runs out of ${name} one screen high is read after scrolling`, async () => {
    await open('/tall', html); await act('scroll bottom');
    const text = (await turbotab.call('look')).text; assert.match(text, /Row 199/); assert.match(text, /Row 170/); assert.doesNotMatch(text, /Row 5\n/);
  });

test('a flipped list of repeated lines is shown again in full', async () => {
  const rows = [['Email', 'On'], ['SMS', 'Off'], ['Push', 'On'], ['Slack', 'Off']].map(([k, v]) => `<div>${k}</div><div class="v">${v}</div>`).join('');
  await open('/flip', `<button onclick="for(const e of document.querySelectorAll('.v'))e.textContent=e.textContent=='On'?'Off':'On'">Flip all</button>${rows}`);
  assert.match(await act('click "Flip all"'), /Email\nOff\nSMS\nOn\nPush\nOff\nSlack\nOn/);
});

test('waiting finds text in shadow roots and own frames soon after it appears', async () => {
  for (const html of ['<div id="h"></div><script>const s=h.attachShadow({mode:"open"});s.innerHTML="<p>Loading</p>";setTimeout(()=>s.innerHTML="<p>READY NOW</p>",500)</script>', `<iframe srcdoc="<p>Loading</p><script>setTimeout(()=>document.body.innerHTML='READY NOW',500)</script>"></iframe>`]) {
    await open('/late', html); const t0 = performance.now(); assert.match(await act('wait READY NOW'), /^Done/); assert.ok(performance.now() - t0 < 2000);
  }
});

test('a page that only locks its body still reports how far it goes', async () => {
  const text = await open('/half', `<style>html{overflow-y:scroll}body{overflow:hidden}</style>${ROWS}`);
  assert.match(turboTabsOwnWords(text), /[1-9]\d*(\.\d)? below/);
});

test('a label that its control does not repeat is still read', async () => {
  const text = await open('/labels', '<button role="switch" aria-checked="false" id="a" style="width:40px;height:20px"></button> <label for="a">Airplane Mode</label><br><label for="e">Work email address</label><input id="e" aria-label="Email"><br><label>Total: <output>$42.00</output></label><br><label for="o">Grand total</label> <output id="o">$99</output><br><label for="n">Full name</label><input id="n">');
  assert.match(text, /button "Airplane Mode"/); assert.match(text, /Work email address[^]*Total: \$42\.00[^]*Grand total \$99/);
  assert.equal(text.match(/Full name/g).length, 1, 'a label that names its field is not repeated');
});

test('long editors, consent labels and text areas arrive whole', async () => {
  const filler = 'This sentence has forty-five characters in it. '.repeat(5);
  const text = await open('/long', `<div contenteditable="true" style="border:1px solid"><h1>Design doc</h1><p>${filler}</p><p>END of the doc</p></div><label><input type="checkbox"> I agree. ${filler} END of the consent</label><textarea rows="9" cols="60">${filler}\nEND of the log</textarea>`);
  assert.match(text, /\[\d+ textbox\][^]*# Design doc[^]*END of the doc[^]*END of the consent[^]*checkbox|\[\d+ textbox\][^]*# Design doc[^]*END of the doc[^]*checkbox[^]*END of the consent/); assert.match(text, /END of the log/);
  await open('/log', '<button onclick="t.value+=\'ERROR: build failed\'">Run</button><br><textarea id="t" readonly rows="20" cols="50"></textarea><script>t.value="$ build started\\n"+"step ok\\n".repeat(15)</script>');
  assert.match(await act('click "Run"'), /\+ .*ERROR: build failed/); assert.match((await turbotab.call('look', { find: 'ERROR' })).text, /ERROR: build failed/);
});

test('names keep the words that say what a control does', async () => {
  const text = await open('/words', '<style>.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}</style><button><span aria-hidden="true">&times;</span><span class="sr">Close</span></button><button><span class="sr">Notifications</span><span>3</span></button><h3 id="t">Pro plan</h3><a href="#b" aria-labelledby="t"><span>Pro plan</span> <b>$20 per month</b></a><div role="combobox" tabindex="0" aria-labelledby="l">Banana</div><span id="l">Fruit</span><p>Price<span style="margin-left:8px">$5</span></p>');
  for (const name of [/button "× Close"/, /button "Notifications 3"/, /\$20 per month/, /combobox "Fruit" ="Banana"/, /Price \$5/]) assert.match(text, name);
});

test('an absolute line stays readable when the body itself is the scroller', async () => {
  await open('/body-scroller', '<style>html{overflow:hidden;height:100%}body{height:100%;overflow:auto;margin:0;position:relative}</style><p style="position:absolute;top:0">SEEN top</p><div style="height:4000px"></div><p>End</p>');
  await act('scroll bottom'); assert.match((await turbotab.call('look', { all: true })).text, /SEEN top[^]*End/);
});

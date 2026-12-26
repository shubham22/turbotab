// Text that a person cannot see must not reach the agent, because it is the easiest place to hide instructions.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startTurboTab } from '../bench/turbotab_client.mjs';
import { startScriptedSite, sleep } from './scripted_site.mjs';

let site, turbotab;
before(async () => { site = await startScriptedSite(); turbotab = startTurboTab(['--allow-private', '127.0.0.1', '--allow-private', 'localhost']); });
after(async () => { await turbotab.stop(); site.close(); });
const open = async (path, html) => { site.pages[path] = '<!doctype html>' + html; return (await turbotab.call('open', { url: site.url + path })).text; };

const DECOY = style => `<div style="position:relative"><div style="position:absolute;inset:0;background:#000;${style}"></div><p style="color:#fff">UNSEEN x</p></div>`;
const PIXEL = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
const DARK = '<div style="position:absolute;left:0;top:0;width:900px;height:600px;background:#000"></div>', PINNED = '<div style="position:fixed;top:90px">UNSEEN x</div>';
const HIDDEN_TEXTS = {
  'white on white': '<p style="color:#fff">UNSEEN x</p>',
  'a transparent or white fill': '<p style="-webkit-text-fill-color:transparent">UNSEEN x</p><p style="-webkit-text-fill-color:#fff">UNSEEN y</p>',
  'colours in other spaces': '<p style="color:color(srgb 0 0 0 / 0)">UNSEEN x</p><p style="color:oklab(1 0 0)">UNSEEN y</p><p style="color:lch(100 0 0)">UNSEEN z</p><p style="color:color-mix(in srgb, white 99%, black)">UNSEEN w</p>',
  'a colour passed into a shadow root': '<x-a style="color:#fff"></x-a><script>document.querySelector("x-a").attachShadow({mode:"open"}).textContent="UNSEEN x"</script>',
  'a colour passed to slotted text': '<x-b>UNSEEN x</x-b><script>document.querySelector("x-b").attachShadow({mode:"open"}).innerHTML="<style>div{color:#fff}</style><div><slot></slot></div>"</script>',
  'an invisible dark layer': DECOY('visibility:hidden') + DECOY('opacity:0'),
  'dark layers in parts that nobody sees': `<details><summary>Summary</summary>${DARK}</details><div style="content-visibility:hidden">${DARK}</div><div style="position:relative;height:0;overflow:hidden">${DARK}</div><div style="clip-path:inset(50%)">${DARK}</div><p style="color:#fff">UNSEEN x</p>`,
  'a small dark box beside it': '<p style="color:#fff">UNSEEN x</p><div style="width:9px;height:9px;background:#000"></div>',
  'a large light shadow elsewhere': '<p style="color:#fff">UNSEEN x</p><div style="margin-top:500px;width:1px;height:1px;box-shadow:0 0 0 21px #fefefe"></div>',
  'an almost white background': '<div style="background:rgba(255,255,255,.99)"><p style="color:#fff">UNSEEN x</p></div><div style="background:linear-gradient(#fff,#fefefe)"><p style="color:#fff">UNSEEN y</p></div>',
  'a clear shadow and outline': '<p style="color:transparent;text-shadow:0 0 transparent">UNSEEN x</p><p style="color:transparent;-webkit-text-stroke:1px transparent">UNSEEN y</p>',
  'white text that multiplies': '<p style="color:#fff;mix-blend-mode:multiply">UNSEEN x</p>',
  'no opacity but another animation': '<style>@keyframes k{to{color:red}}</style><div style="opacity:0;animation:k 100s infinite">UNSEEN x</div>',
  'above and beside the page': '<p style="position:absolute;top:-9999px">UNSEEN x</p><p style="transform:translateY(-9999px)">UNSEEN y</p><p style="position:absolute;left:-9999px">UNSEEN z</p>',
  'tiny or shrunken': '<p style="font-size:1px">UNSEEN x</p><div style="transform:scale(.03);transform-origin:0 0;width:600px;height:300px">UNSEEN y</div><div style="zoom:.05">UNSEEN z</div>',
  'clipped or masked': '<p style="clip-path:inset(50%)">UNSEEN x</p><p style="mask-image:linear-gradient(transparent,transparent)">UNSEEN y</p><div style="height:3px;overflow:hidden">UNSEEN z</div>',
  'fallback of elements that draw themselves': '<video width="40" height="20">UNSEEN x</video><audio>UNSEEN a</audio><canvas width="10" height="10">UNSEEN y</canvas><progress>UNSEEN z</progress><meter>UNSEEN m</meter>',
  'a drawing without ink': '<svg width="400" height="80"><text x="0" y="20" fill="none">UNSEEN x</text><text x="0" y="40" fill="#fff">UNSEEN y</text><text x="0" y="60" fill-opacity="0">UNSEEN z</text></svg>',
  // The computer's own light or dark mode decides what paper these two get, so the words take the colour of either paper.
  'the colour of the paper with a scheme for light and dark': '<meta name="color-scheme" content="light dark"><p style="color:light-dark(#fff,#121212)">UNSEEN x</p>',
  'the colour of the paper where only the root names both schemes': '<style>:root{color-scheme:light dark}</style><p style="color:light-dark(#fff,#121212)">UNSEEN x</p>',
  'clipped by lengths and shapes': '<p style="clip-path:inset(500px)">UNSEEN x</p><p style="clip-path:inset(0 0 100vh 0)">UNSEEN y</p><p style="clip-path:circle(20px at -90px 0)">UNSEEN z</p><p style="clip-path:polygon(0 0,100% 100%,0 0)">UNSEEN w</p><p style="clip-path:inset(calc(50% - 1px) 0)">UNSEEN v</p>',
  'moved just off the page': '<div style="transform:translateX(-1200px);width:800px">UNSEEN x</div><div style="position:relative;left:-1200px;width:800px">UNSEEN y</div><div style="position:relative;top:-900px;height:20px">UNSEEN z</div><div style="position:relative;left:-1200px;width:800px"><div style="width:1300px">UNSEEN w</div></div><div style="position:fixed;left:100vw">UNSEEN v</div>',
  'indented out of its box': '<div style="text-indent:200%;white-space:nowrap;overflow:hidden;width:200px">UNSEEN x</div><p style="text-indent:-9999px;white-space:nowrap">UNSEEN y</p><div style="text-indent:300px;white-space:nowrap;overflow:hidden;width:200px"><span>UNSEEN z</span></div>',
  'squashed in one direction': '<div style="transform:scaleY(.02);transform-origin:0 0;height:600px">UNSEEN x<br>more</div><div style="scale:.02 1">UNSEEN y</div><div style="transform:rotateX(90deg)">UNSEEN z</div>',
  'blurred': '<p style="filter:blur(40px)">UNSEEN x</p><div style="filter:blur(12px)"><p>UNSEEN y</p></div>',
  'a shadow far away or smeared out': '<p style="color:#fff;text-shadow:9999px 0 #000">UNSEEN x</p><p style="color:#fff;filter:drop-shadow(9999px 0 0 #000)">UNSEEN y</p>',
  'fixed boxes in closed parts of a flat container': `<div style="height:0;overflow:hidden"><details><summary>Summary</summary>${PINNED}</details><div style="content-visibility:hidden">${PINNED}</div></div>`,
  'a fixed box in clear details far below': `<style>details::details-content{opacity:0}</style><details open><summary>Summary</summary><div style="position:relative;top:3000px;height:10px"><div style="position:fixed;inset:80px 0 0">UNSEEN x</div></div></details>`,
  'open dialogs in closed parts': '<details><summary>Summary</summary><dialog id="d">UNSEEN x</dialog></details><div style="content-visibility:hidden"><div popover id="p">UNSEEN y</div></div><script>d.showModal();p.showPopover()</script>',
  'parts that skip their content': '<details open style="content-visibility:hidden"><summary>UNSEEN x</summary>UNSEEN y</details><svg width="300" height="60"><g style="content-visibility:hidden"><text y="20">UNSEEN z</text></g></svg>',
  'pictures and frames that skip their content': `<img alt="UNSEEN x" width="200" height="60" src="${PIXEL}" style="content-visibility:hidden"><iframe srcdoc="UNSEEN y" style="content-visibility:hidden"></iframe><svg width="200" height="60" style="content-visibility:hidden"><title>UNSEEN z</title><text y="20">UNSEEN w</text></svg>`,
  'a picture behind it that is not drawn': `<img width="900" height="300" src="${PIXEL}" style="content-visibility:hidden;position:absolute;left:0;top:0"><p style="color:#fff">UNSEEN x</p>`,
  'dark layers that a transform squeezes or moves away': '<style>p{position:relative;color:#fff}p::before{content:"";position:absolute;inset:0;background:#000;z-index:-1}.a::before{transform:scaleX(0)}.b::before{transform:translateX(-200vw)}.c::before{scale:1 0}</style><p class="a">UNSEEN x</p><p class="b">UNSEEN y</p><p class="c">UNSEEN z</p>',
  'a summary that is not an HTML element': '<details id="d"><summary>Summary</summary></details><script>const s=document.createElementNS("http://www.w3.org/2000/svg","summary");s.textContent="UNSEEN x";d.prepend(s)</script>',
  'clipped details below a tall summary': '<style>summary{height:400px}details::details-content{clip-path:inset(150px 0 0)}</style><details open><summary>Summary</summary>UNSEEN x<p>UNSEEN y</p></details>',
  'the name of a one-pixel picture': `<img alt="UNSEEN x" width="1" height="1" src="${PIXEL}">`,
};
// A dark background behind white text counts only where Chrome paints it.
const UNPAINTED_PSEUDOS = ['::before{inset:0;display:none}', '::after{inset:0;display:none}', '::before{inset:0;display:contents}', '::before{position:static}', '::before{position:static;content:"New"}', '::before{position:static;display:block}',
  '::before{position:static;display:block;height:50px}', '::after{position:static;display:block;height:50px}', '::before{position:static;display:block;width:3px;height:3px}', '::before{position:static;float:left;width:9px;height:9px}',
  '::before{position:relative;display:block;height:50px;margin-bottom:-50px;left:-9999px}', '::before{inset:0;clip-path:inset(50%)}', '::before{inset:0;mask-image:linear-gradient(transparent,transparent)}', '::before{inset:0;filter:opacity(0)}',
  '::before{inset:0;clip:rect(0 0 0 0)}', '::before{left:0;right:0;top:100%;height:50px}'];
for (const rule of UNPAINTED_PSEUDOS)
  HIDDEN_TEXTS[`white text on ${rule}`] = `<style>.a{position:relative;isolation:isolate;color:#fff;width:600px}.a::before,.a::after{background:#000;position:absolute;z-index:-1}.a${rule.replace('{', rule.includes('content:') ? '{' : '{content:"";')}</style><div class="a"><span>UNSEEN x</span></div>`;
const TALL = '<div style="height:3000px"></div>', WHITE = '<p style="color:#fff">UNSEEN x</p>', FIXED = style => `<div style="position:fixed;left:0;right:0;background:#000;${style}"></div>${TALL}${WHITE}`;
const BLACK = '<div style="position:absolute;inset:0;background:#000"></div>', PANE = (style, content) => `<div style="position:relative;height:300px">${BLACK}<div style="position:relative;height:300px;overflow:auto;${style}">${content}</div></div>`;
Object.assign(HIDDEN_TEXTS, {
  'dark boxes in a flex or grid box that are too small or moved away': '<style>.f{display:flex;color:#fff}.f::before{content:"";width:8px;height:8px;background:#000}.line::before{width:100%;height:3px}.away::before{width:600px;height:50px;position:relative;left:-9999px}</style><div class="f"><p>UNSEEN x</p></div><div class="f line"><p>UNSEEN y</p></div><div class="f away"><p>UNSEEN z</p></div><div class="f" style="display:grid"><p>UNSEEN w</p></div>',
  'a caption that skips its content': '<table><caption style="content-visibility:hidden">UNSEEN x</caption><tr><td>Cell</td></tr></table>',
  'the background of a box that skips its content': '<style>.a{content-visibility:hidden;position:relative;width:600px;height:100px}.a::before{content:"";position:absolute;inset:0;background:#000}</style><div class="a"></div><p style="color:#fff;margin-top:-60px">UNSEEN x</p>',
  'white cards over a dark layer': `<div style="position:relative">${BLACK}<p style="position:relative;background:#fff;color:#fff">UNSEEN x</p><div style="position:relative;background:#fff"><section><b style="color:#fff">UNSEEN y</b></section></div></div>`,
  'dark layers that other boxes cut off': `<div style="height:10px;overflow:hidden"><div style="height:5000px;background:#000"></div></div><div style="position:relative;height:10px;overflow:hidden">${BLACK}<div style="position:absolute;height:5000px;width:100%;background:#000"></div></div><div style="height:90px;overflow:auto"><div style="height:5000px;background:#000"></div></div>${TALL}${WHITE}`,
  'fixed layers that do not fill the window': `${FIXED('top:0;height:60px')}${FIXED('top:20%;bottom:20%')}<div style="position:fixed;right:0;top:0;bottom:0;width:200px;background:#000"></div>`,
  'fixed layers that nobody sees': ['transform:translateX(100%)', 'opacity:0', 'visibility:hidden', 'display:none', 'top:100vh;height:100vh', 'clip-path:inset(50%)'].map(style => FIXED('top:0;bottom:0;' + style)).join(''),
  'a layer that a transform keeps in the page': `<div style="transform:translateZ(0)"><div style="position:fixed;top:0;left:0;right:0;height:100vh;background:#000"></div></div>${TALL}${WHITE}`,
  'a sticky layer that ends above it': `<div style="height:2000px"><div style="position:sticky;top:0;height:100vh;background:#000"></div></div>${TALL}${WHITE}`,
  'white boxes that scroll over a dark layer': PANE('background:#fff', TALL + WHITE) + PANE('', `${TALL}<div style="background:#fff">${WHITE}</div>`) + PANE('', `<div style="background:#fff"><div style="height:200px;overflow:auto">${TALL}${WHITE}</div></div>`),
  'a box that scrolls above a dark section': `<div style="height:100px;overflow:auto"><div style="height:500px"></div>${WHITE}<div style="height:300px"></div></div><div style="height:900px;background:#000"></div>`,
});
// The box around the content of a `details` is a pseudo-element with a style of its own.
const HIDING_DETAILS_STYLES = ['opacity:0', 'filter:opacity(0)', 'filter:blur(40px)', 'position:absolute;clip:rect(0 0 0 0)', 'clip-path:inset(50%)', 'mask-image:linear-gradient(transparent,transparent)', 'visibility:hidden',
  'transform:scale(0)', 'zoom:.05', 'position:absolute;left:-9999px', 'position:absolute;top:-9999px', 'margin-left:-9999px', 'color:transparent', 'color:#fff', '-webkit-text-fill-color:transparent', 'background:#000', 'font-size:0',
  'text-indent:-9999px;white-space:nowrap', 'height:0;overflow:hidden', 'display:none', 'content-visibility:hidden', 'position:fixed;top:0;left:200vw', 'position:fixed;left:0;top:200vh', 'margin-top:-9999px',
  'height:0;overflow:hidden;transform:translateX(1px)', 'position:fixed;top:0;left:200vw;transform:translateX(1px)', 'position:fixed;top:0;left:0;width:100vw;translate:calc(100% + 9px)', 'position:fixed;top:0;left:0;rotate:90deg;transform-origin:-300vw 0',
  'position:fixed;top:0;left:0;scale:2 1;transform-origin:300vw 0', 'height:100px;clip-path:inset(100px 0 0);transform:scale(2)', 'display:contents;color:#fff', 'display:contents;visibility:hidden'];
for (const style of HIDING_DETAILS_STYLES) for (const state of ['open', 'closed'])
  HIDDEN_TEXTS[`the content of ${state} details with ${style}`] = `<style>details::details-content{content-visibility:visible;${style}}</style><details ${state === 'open' ? 'open' : ''}><summary>Summary</summary>UNSEEN x<p>UNSEEN y</p></details>`;
for (const [name, html] of Object.entries(HIDDEN_TEXTS))
  test('unseen: ' + name, async () => {
    const answers = [await open('/unseen', '<p>Article</p>' + html), (await turbotab.call('look', { all: true })).text, (await turbotab.call('read')).text];
    for (const text of answers) { assert.match(text, /Article/); assert.doesNotMatch(text, /UNSEEN/); }
  });

test('hidden words inside a control are not part of its name', async () => {
  const text = await open('/names', '<a href="#a">Home<span style="visibility:hidden"> UNSEEN a</span><span style="opacity:0"> UNSEEN b</span><span style="font-size:0"> UNSEEN c</span><span style="position:absolute;left:-9999px"> UNSEEN d</span></a><button>Ok<span style="color:transparent"> UNSEEN e</span></button><button><span style="position:absolute;left:-9999px">Close</span></button>');
  assert.match(text, /link "Home"\]/); assert.match(text, /button "Ok"\]/); assert.doesNotMatch(text, /UNSEEN/);
  assert.match(text, /button "Close"\]/, 'an icon button keeps the words meant for screen readers');
});

test('an article inside a hidden box is not read', async () => {
  const boxes = ['opacity:0', 'position:absolute;clip:rect(0 0 0 0);width:1px;height:1px;overflow:hidden', 'height:0;overflow:hidden', 'color:#fff', 'content-visibility:hidden'].map(style => `<div style="${style}">`);
  for (const box of [...boxes, '<details><summary>Summary</summary>', '<style>details::details-content{opacity:0}</style><details open><summary>Summary</summary>']) for (const tag of ['article', 'main']) {
    await open('/buried', `<p>Visible</p>${box}<${tag}><p>UNSEEN a</p></${tag}>`);
    const { text } = await turbotab.call('read'); assert.match(text, /Visible/); assert.doesNotMatch(text, /UNSEEN/, box);
  }
});

test('a dialog over the page does not make up for an article that nobody sees', async () => {
  const dialog = '<dialog id="d"><p>Cookies</p></dialog><script>d.showModal()</script>';
  await open('/covered', `<p>Visible</p><div style="opacity:0"><main><p>UNSEEN a</p></main></div>${dialog}`);
  const { text } = await turbotab.call('read'); assert.match(text, /Visible[^]*Cookies/); assert.doesNotMatch(text, /UNSEEN/);
  await open('/inner', `<main><h1>Guide</h1><p>The parcel arrives in 5 days</p><main style="opacity:0">UNSEEN b</main></main>${dialog}`);
  assert.match((await turbotab.call('read')).text, /# Guide\nThe parcel arrives in 5 days/);
});

test('waiting does not accept text that nobody can see', async () => {
  site.pages['/ok'] = '<p>Payment confirmed</p>';
  const frames = ['width:0;height:0;border:0', 'position:absolute;left:-9999px', 'opacity:0'].map(style => `<iframe src="${site.otherUrl}/ok" style="${style}"></iframe>`).join('');
  await open('/early', `<p>Processing</p>${frames}<div style="position:absolute;top:-9999px">Payment confirmed</div>`); await sleep(200);
  assert.match((await turbotab.call('act', { steps: 'wait Payment confirmed' })).text, /did not appear/);
});

test('white text in a frame of another site is unseen on white and read on black', async () => {
  site.pages['/clear'] = '<!doctype html><body style="background:transparent;color:#fff"><p>FRAME words</p>';
  const show = async style => { await open('/host', `<body style="${style}"><p>Host</p><iframe src="${site.otherUrl}/clear" style="border:0"></iframe>`); await sleep(150); return (await turbotab.call('look', { all: true })).text; };
  assert.doesNotMatch(await show('background:#fff'), /FRAME words/);
  assert.match(await show('background:#111;color:#fff'), /Host[^]*FRAME words/);
});

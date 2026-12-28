// Cards, rows and trees hold controls of their own. A step must reach the one it names and never a neighbour.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startTurboTab } from '../bench/turbotab_client.mjs';
import { startScriptedSite } from './scripted_site.mjs';

let site, turbotab;
before(async () => { site = await startScriptedSite(); turbotab = startTurboTab(['--allow-private', '127.0.0.1']); });
after(async () => { await turbotab.stop(); site.close(); });
const LOG = '<!doctype html><p id="o">none</p><script>const L=t=>o.textContent=t</script>';
const open = async html => { site.pages['/n'] = LOG + html; return (await turbotab.call('open', { url: site.url + '/n' })).text; };
const act = async steps => (await turbotab.call('act', { steps })).text;
const numberOf = (text, kind) => text.match(new RegExp(`\\[(\\d+) ${kind}`))[1];

const ROW = 'cursor:pointer;width:400px;height:60px;display:flex;justify-content:center;align-items:center';
const INNER = {
  'a button by role': `<div role="button" onclick="event.stopPropagation();L('DELETED')" style="width:100px;height:40px">Delete</div>`,
  'an element with a script': `<span onclick="event.stopPropagation();L('DELETED')" style="display:inline-block;width:100px;height:40px">Archive</span>`,
  'a label with a checkbox': `<label style="width:100px" onclick="event.stopPropagation()"><input type="checkbox" onchange="L('DELETED')">Subscribe</label>`,
  'a button of a component': `<x-del></x-del>`,
};
const COMPONENT = `<script>customElements.define('x-del',class extends HTMLElement{connectedCallback(){this.attachShadow({mode:'open'}).innerHTML='<button style="width:100px;height:40px">Remove</button>';this.shadowRoot.querySelector('button').onclick=e=>{e.stopPropagation();L('DELETED')}}})</script>`;
for (const [name, inner] of Object.entries(INNER))
  test('a click on a card misses ' + name + ' in its middle', async () => {
    const text = await open(`${COMPONENT}<div onclick="L('OPENED')" style="${ROW}"><span style="width:80px">Invoice 42</span>${inner}<span style="width:80px">due May</span></div>`);
    assert.match(text, /Invoice 42[^]*\[\d+ (button|clickable|checkbox)[^]*due May/, 'the inner control has a number of its own');
    assert.match(await act('click ' + numberOf(text, 'clickable')), /\+ OPENED/);
  });

test('a card that its inner control fills is refused, and the inner one works', async () => {
  const text = await open(`<div onclick="L('OPENED')" style="cursor:pointer;width:200px"><button onclick="event.stopPropagation();L('DELETED')" style="display:block;width:200px;height:50px">Delete</button></div>`);
  const answer = await act('click ' + numberOf(text, 'clickable')); assert.match(answer, /covered by a control inside it[^]*button "Delete"/); assert.doesNotMatch(answer, /DELETED/);
  assert.match(await act('click "Delete"'), /\+ DELETED/);
});

// Large shops draw a button as text and lay a transparent submit input over it, which takes the click.
const DRAWN = (input, text = 'Add to cart') => `<style>.b{cursor:pointer;display:inline-block;position:relative;width:200px;height:32px;background:#fc0}.b input{position:absolute;left:0;top:0;width:100%;height:100%;opacity:.01;z-index:2}</style><span class="b"><span>${input}<span aria-hidden="true">${text}</span></span></span>`;
test('a drawn button is clicked through the transparent control that covers it', async () => {
  const text = await open(DRAWN(`<input type="submit" onclick="L('ADDED')">`));
  assert.match(await act('click ' + numberOf(text, 'clickable')), /\+ ADDED/); await open(DRAWN(`<input type="submit" onclick="L('ADDED')">`)); assert.match(await act('click "Add to cart"'), /\+ ADDED/);
});

test('a transparent control that is disabled is refused with the reason, and one that picks a file says how', async () => {
  await open(DRAWN('<input type="submit" disabled>')); assert.match(await act('click "Add to cart"'), /is disabled/);
  await open(DRAWN('<input type="file">', 'Upload')); assert.match(await act('click "Upload"'), /The page asked for a file and got none/);
});

test('an invisible control of another name that fills a card is never clicked instead of the card', async () => {
  for (const hidden of ['<input type="submit" value="Delete" onclick="L(`DELETED`)">', '<button onclick="L(`DELETED`)">Delete</button>']) {
    const text = await open(DRAWN(hidden, 'Invoice 42').replace('.b input{', '.b input,.b button{')); const answer = await act('click ' + numberOf(text, 'clickable'));
    assert.match(answer, /covered by a control inside it/); assert.doesNotMatch(answer, /DELETED/);
  }
  await open(DRAWN('<input type="submit" value="Add to cart" onclick="L(`ADDED`)">')); assert.match(await act('click "Add to cart"'), /\+ ADDED|matches 2 places/);
});

test('the name of an invisible input has to be part of the text that a person sees', async () => {
  const refused = async (input, text, name) => { await open(DRAWN(input.replace('>', ' onclick="L(`WRONG`)">'), text)); const answer = await act(`click "${name}"`); assert.match(answer, /failed/, input + text); assert.doesNotMatch(answer, /WRONG/); };
  await refused('<input type="submit" title="Delete account">', 'Add to cart', 'Add to cart');
  await refused('<input type="submit" id="i"><label for="i" style="display:none">Delete account</label>', 'Add to cart', 'Add to cart');
  await refused('<input type="submit" value="Delete account">', 'Continue<b style="display:none">Delete account</b>', 'Continue');
  await refused('<input type="submit" value="color">', 'Buy<style>.q{color:red}</style>', 'Buy');
  await refused('<input type="submit" value="Pay">', 'Save payment method', 'Save payment method');
});

test('an invisible frame over a button is never clicked instead of the button', async () => {
  const frame = `<iframe style="position:absolute;inset:0;width:100%;height:100%;opacity:0;border:0" srcdoc="<body style='margin:0;height:100vh' onclick='parent.L(&quot;FRAME&quot;)'>"></iframe>`;
  for (const [tag, attrs] of [['div', 'role="button" tabindex="0"'], ['a', 'href="#more"']]) {
    await open(`<${tag} ${attrs} onclick="L('SAVED')" style="position:relative;display:block;width:200px;height:40px">Save draft${frame}</${tag}>`);
    const answer = await act('click "Save draft"'); assert.match(answer, /covered by a control inside it/); assert.doesNotMatch(answer, /FRAME|SAVED/);
  }
});

test('an invisible link in a label is never clicked instead of the checkbox', async () => {
  await open(`<label style="position:relative;display:block;width:200px;height:40px"><input type="checkbox" onclick="L('CHECKED')"><a href="#x" onclick="L('LINK')" style="position:absolute;inset:0;opacity:0">ad</a> Subscribe</label>`);
  assert.doesNotMatch(await act('click "Subscribe"'), /LINK/);
});

test('a control in a disabled group of fields is called disabled', async () => {
  await open(`<fieldset disabled><button onclick="L('SENT')">Send</button></fieldset>`); assert.match(await act('click "Send"'), /is disabled/);
});

test('a click on a row misses the delete button that only shows on hover', async () => {
  const text = await open(`<style>.d{opacity:0;width:100px;height:40px}.r:hover .d{opacity:1}</style><div class="r" onclick="L('OPENED')" style="${ROW}"><span style="width:80px">Invoice 42</span><button class="d" onclick="event.stopPropagation();L('DELETED')">Delete</button><span style="width:80px">due May</span></div>`);
  assert.match(await act('click ' + numberOf(text, 'clickable')), /\+ OPENED/);
});

test('every tree item has a number, and a folder is clicked on its own row', async () => {
  for (const files of [3, 20]) {
    const text = await open(`<ul role="tree"><li role="treeitem" tabindex="0" aria-expanded="true"><span>src</span><ul role="group">${Array.from({ length: files }, (_, i) => `<li role="treeitem">file${i}.blood</li>`).join('')}</ul></li></ul><script>document.querySelector('[role=tree]').onclick=e=>L('clicked '+e.target.closest('[role=treeitem]').firstChild.textContent)</script>`);
    assert.equal(text.match(/\d+ treeitem/g).length, files + 1); assert.match(text, new RegExp(`file${files - 1}\\.blood`));
    assert.match(await act('click ' + numberOf(text, 'treeitem')), /clicked src/); assert.match(await act('click "file2.blood"'), /clicked file2/);
  }
});

test('a hidden menu inside a button does not take its name away', async () => {
  assert.match(await open('<button>Options<ul style="display:none"><li role="menuitem">Rename</li></ul></button>'), /button "Options"\]/);
});

test('a labelled control that holds others keeps its label', async () => {
  const text = await open('<div role="combobox" aria-label="Country" tabindex="0">Pick one<div role="option">Canada</div></div><li role="treeitem" aria-label="Folder src">src<button>Rename</button></li>');
  assert.match(text, /combobox "Country"\][^]*Pick one[^]*option "Canada"/); assert.match(text, /treeitem "Folder src"\][^]*src[^]*button "Rename"/);
});

test('a folded section with a script keeps its content folded', async () => {
  const text = await open('<details onclick="1"><summary>Details</summary>FOLDED</details>'); assert.match(text, /button "Details" collapsed/); assert.doesNotMatch(text, /FOLDED/);
});

test('hundreds of clickable boxes in each other do not slow a look down', async () => {
  const started = performance.now(); assert.match(await open('<div onclick="1">'.repeat(400) + '<span></span>'.repeat(3000) + 'leaf'), /leaf/);
  assert.ok(performance.now() - started < 10000);
});

test('typing never lands in a field that was not named', async () => {
  for (const [other, name] of [['<div role="textbox" aria-label="Note" style="border:1px solid;width:200px;height:30px"></div>', 'Note'], ['<div inert><input aria-label="Coupon"></div>', 'Coupon'], ['<div role="textbox" aria-label="Code" style="width:200px;height:30px" onmousedown="event.preventDefault()"></div>', 'Code']]) {
    await open('<input aria-label="Email">' + other); await act('type "Email" ada@example.com');
    const text = await act(`type "${name}" SAVE10`); assert.match(text, /failed/, name); assert.doesNotMatch(text, /SAVE10"\]/, name);
    assert.match((await turbotab.call('look')).text, /"Email" ="ada@example.com"/, name);
  }
});

test('a field that hands the focus to a hidden input can be typed in twice', async () => {
  const text = await open(`<div role="textbox" tabindex="0" aria-label="Code" id="f" style="border:1px solid;width:200px;height:30px;position:relative"><input id="h" style="position:absolute;opacity:0;width:100%;height:100%" oninput="L('code '+value)"></div><script>f.onfocus=()=>h.focus()</script>`);
  assert.match(text, /textbox "Code"/); assert.match(await act('type "Code" 12'), /code 12/); assert.match(await act('type "Code" 34'), /code 34/);
});

test('names work in steps the way TurboTab shows them', async () => {
  const names = { 'Daten&shy;schutz&shy;einstellungen': 'Datenschutzeinstellungen', 'config.&#8203;yaml': 'config.yaml', 'Invoice &#8206;#42': 'Invoice #42', 'Show [3 items]': 'Show (3 items]' };
  for (const [html, shown] of Object.entries(names)) {
    const text = await open(`<button onclick="L('OK')">${html}</button>`); assert.ok(text.includes(`button "${shown}"`), shown);
    assert.match(await act(`click "${shown}"`), /\+ OK/, shown);
  }
  const cut = 'a'.repeat(158) + '…'; assert.ok((await open(`<button onclick="L('OK')" aria-label="${'a'.repeat(158)}😀 tail tail">&times;</button>`)).includes(cut)); assert.match(await act(`click "${cut}"`), /\+ OK/);
  await open('<button onclick="L(\'OK\')">Show [3 items]</button>'); assert.match(await act('click "Show [3 items]"'), /\+ OK/);
  await open(`<p id="s"></p><script>setTimeout(()=>s.innerHTML='Daten&shy;schutz saved, uploaded [3 files]',200)</script>`); assert.match(await act('wait Datenschutz saved, uploaded [3 files]'), /Done/);
  assert.match((await turbotab.call('look', { find: 'uploaded [3 files]' })).text, /Lines containing/);
});

test('a component button is not covered by the words put into it', async () => {
  await open(`<x-b></x-b><script>customElements.define('x-b',class extends HTMLElement{connectedCallback(){this.attachShadow({mode:'open'}).innerHTML='<button style="padding:0;border:1px solid"><slot></slot></button>';this.shadowRoot.querySelector('button').onclick=()=>L('SAVED')}});document.querySelector('x-b').innerHTML='<span style="display:inline-block;padding:0 30px">Save changes</span>'</script>`);
  assert.match(await act('click "Save changes"'), /SAVED/);
});

test('controls without a box of their own are clicked on their text', async () => {
  const text = await open(`<button style="display:contents" onclick="L('GO')">Plain contents</button>`);
  assert.match(await act('click ' + numberOf(text, 'button')), /\+ GO/);
  await open(`<a href="#x" style="display:contents" onclick="L('WENT')"><span>Read the docs</span></a>`); assert.match(await act('click "Read the docs"'), /\+ WENT/);
});

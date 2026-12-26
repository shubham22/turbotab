// Answers leave out what the model has just read, and a refused name comes with the numbers that settle it.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startTurboTab } from '../bench/turbotab_client.mjs';
import { startScriptedSite } from './scripted_site.mjs';

let site, turbotab;
before(async () => { site = await startScriptedSite(); turbotab = startTurboTab(['--allow-private', '127.0.0.1']); });
after(async () => { await turbotab.stop(); site.close(); });
const page = (path, html) => { site.pages[path] = '<!doctype html>' + html; };
const open = async path => (await turbotab.call('open', { url: site.url + path })).text;
const act = async steps => (await turbotab.call('act', { steps })).text;
const look = async (input = {}) => (await turbotab.call('look', input)).text;

const MENU = `<nav>${Array.from({ length: 30 }, (_, i) => `<a href="/menu${i}" style="display:block">Department number ${i}</a>`).join('')}</nav>`;
const LOG = '<p id="o">none</p><script>const L=t=>o.textContent=t</script>';

test('a menu that the page before had too is left out of the next page', async () => {
  page('/one', `<title>One</title>${MENU}<h1>First article</h1><a href="/two">Next article</a>`); page('/two', `<title>Two</title>${MENU}<h1>Second article</h1>`); page('/menu7', '<h1>Seventh department</h1>');
  const first = await open('/one'); assert.match(first, /Department number 7"/); assert.match(first, /Department number 29"/);
  const second = await act('click "Next article"');
  assert.match(second, /# Second article/); assert.doesNotMatch(second, /Department number 7"/); assert.ok(second.length < first.length / 3, `${second.length} of ${first.length} bytes`);
  assert.match(second, /\(30 lines as on the page before, from \[\d+ link "Department number 0"\] to \[\d+ link "Department number 29"\]/);
  assert.match(await look(), /Department number 7"/, 'look shows the menu with its new numbers');
  assert.match(await act('click "Department number 7"'), /Seventh department/, 'a control that was left out still works by name');
});

test('open shows the screen and half a screen below it, and find reaches the rest', async () => {
  page('/long', `<style>p{margin:0;height:100px}</style>${Array.from({ length: 60 }, (_, i) => `<p>Row number ${i} of the list</p>`).join('')}`);
  const text = await open('/long'), last = Math.max(...[...text.matchAll(/Row number (\d+)/g)].map(m => +m[1]));
  assert.ok(last >= 9 && last <= 14, `the last row is ${last}`); assert.match(text, /screens above and [1-9][\d.]* below/);
  assert.match(await look({ find: 'Row number 55' }), /Row number 57/, 'two lines after the match');
});

test('find with many matches shows one line around each, and only the first options of a long select', async () => {
  const options = Array.from({ length: 60 }, (_, i) => `<option>Department ${i}</option>`).join('');
  page('/many', `<select aria-label="Departments">${options}</select>${Array.from({ length: 40 }, (_, i) => `<p>Far before ${i}</p><p>Near before ${i}</p><p>Price ${i} of a thing that has quite a long name</p><p>Near after ${i}</p><p>Far after ${i}</p>`).join('')}`);
  await open('/many'); const many = await look({ find: 'Price' });
  assert.match(many, /Near before 3\nPrice 3 .*\nNear after 3\n…/); assert.doesNotMatch(many, /Far (before|after)/);
  const one = await look({ find: 'Price 0 ' }); assert.match(one, /Far before 0\nNear before 0\nPrice 0 .*\nNear after 0\nFar after 0/);
  const beside = await look({ find: 'Far before 0' }); assert.match(beside, /select "Departments"[^\n]*…\]/); assert.ok(beside.length < 700, `${beside.length} bytes`); assert.match(await look({ find: 'Department 59' }), /Department 59/);
});

test('find keeps the button at the end of a long line next to a match', async () => {
  page('/row', `<div style="display:flex"><p>${'A long description of the item. '.repeat(12)}</p><button>Add item 3</button></div><p>Price $39.00</p>`);
  await open('/row'); assert.match(await look({ find: 'Price $39' }), /button "Add item 3"/);
});

test('the same address opened again is shown in full', async () => {
  page('/again', `${MENU}<h1>Again</h1>`); await open('/again'); assert.match(await open('/again'), /Department number 7"/);
});

test('text that was too long for the page before is not called known', async () => {
  const long = Array.from({ length: 400 }, (_, i) => `<p style="margin:0;font-size:6px;line-height:4px">Paragraph ${i} of the long text that both pages have in common</p>`).join('');
  page('/long1', `<h1>Long one</h1>${long}`); page('/long2', `<h1>Long two</h1>${long}`);
  const first = await open('/long1'), shown = +first.match(/Paragraph (\d+) of the long[^\n]*\n(?:[^\n]*\n)?<\/page/)[1]; assert.match(first, /more bytes were cut/); assert.ok(shown < 399);
  const second = await open('/long2'); assert.match(second, new RegExp(`Paragraph ${shown + 2} of`));
});

test('a long page is cut at 14 KB, and --no-answer-limit sends all of it', async () => {
  page('/rows', `<h1>Rows</h1><table>${Array.from({ length: 2000 }, (_, i) => `<tr><td>Row ${i}</td><td>Name ${i}</td></tr>`).join('')}</table>`);
  await open('/rows'); const cut = await look({ all: true }); assert.match(cut, /more bytes were cut/); assert.ok(Buffer.byteLength(cut) < 14_400); assert.doesNotMatch(cut, /Row 1999 /);
  const whole = startTurboTab(['--allow-private', '127.0.0.1', '--no-answer-limit']);
  try {
    assert.doesNotMatch((await whole.call('open', { url: site.url + '/rows' })).text, /Row 1999 /, 'open still shows the part near the screen');
    for (const [tool, input] of [['look', { all: true }], ['read', {}]]) {
      const { text } = await whole.call(tool, input), rows = [...text.matchAll(/^Row (\d+) \| Name \1$/gm)].map(m => +m[1]);
      assert.deepEqual(rows, Array.from({ length: 2000 }, (_, i) => i), tool); assert.doesNotMatch(text, /were cut|More text follows/);
    }
  } finally { await whole.stop(); }
});

test('a name that fits two controls is refused with both numbers', async () => {
  page('/both', `${LOG}<button onclick="L('A')">Remove</button><p>Total</p><button onclick="L('B')">Remove</button>`);
  const text = await open('/both'), [a, b] = [...text.matchAll(/\[(\d+) button "Remove"\]/g)].map(m => m[1]), answer = await act('click "Remove"');
  assert.match(answer, /matches 2 places/); assert.match(answer, new RegExp(`\\[${a} button "Remove"\\]\nTotal\n\\[${b} button "Remove"\\]`)); assert.doesNotMatch(answer, /\+ [AB]\b/);
  assert.match(await act('click ' + b), /\+ B/);
});

const PICTURE = '<img alt="Floods recede" style="width:200px;height:80px">';
test('the picture and the headline of a card count as one link', async () => {
  page('/story', '<h1>The whole story</h1>');
  page('/cards', `<div style="position:relative"><a href="/story">${PICTURE}</a></div><h2><a href="/story">Floods recede</a></h2><a href="/a">Other</a><a href="/b">Other</a>`);
  await open('/cards'); assert.match(await act('click "Other"'), /matches 2 places/); assert.match(await act('click "Floods recede"'), /The whole story/);
});

test('two links with words and the same address may do different things', async () => {
  const row = n => `<p>Lamp ${n} <a href="/cart" onclick="event.preventDefault();L('ADDED ${n}')">Add</a></p>`; page('/rows', LOG + row(1) + row(2));
  await open('/rows'); const answer = await act('click "Add"'); assert.match(answer, /matches 2 places/); assert.doesNotMatch(answer, /ADDED/);
});

test('of the picture and the headline the one that is not covered is clicked', async () => {
  page('/covered', `<div style="position:relative;width:300px"><a href="/story">${PICTURE}</a><div style="position:absolute;inset:0;background:#ccc">Picture</div></div><h2><a href="/story">Floods recede</a></h2>`);
  await open('/covered'); assert.match(await act('click "Floods recede"'), /The whole story/);
});

test('days of a calendar that cannot be picked are summed up', async () => {
  const day = (i, off) => `<td><button ${off ? 'disabled' : ''}>December ${i}, 2026</button></td>`, row = (from, off) => `<tr>${[0, 1, 2, 3, 4, 5, 6].map(i => day(from + i, off)).join('')}</tr>`;
  page('/calendar', `<table>${row(6, true)}${row(13, false)}</table>`); const text = await open('/calendar');
  assert.match(text, /\(7 disabled, from "December 6, 2026" to "December 12, 2026"\)/); assert.match(text, /\[\d+ button "December 13, 2026"\]/); assert.doesNotMatch(text, /December 8, 2026/);
  assert.match(await look({ find: 'December 8, 2026' }), /December 8, 2026" disabled/); assert.match(await act('click "December 8, 2026"'), /is disabled/);
});

test('other disabled controls keep their names', async () => {
  page('/toolbar', ['Save as', 'Delete', 'Archive', 'Export all', 'Rename'].map(n => `<button disabled>${n}</button>`).join('')); const text = await open('/toolbar');
  for (const name of ['Delete', 'Archive', 'Rename']) assert.match(text, new RegExp(`button "${name}" disabled`));
});

test('the numbers of a refused name are found among many similar lines', async () => {
  page('/many', `${LOG}${Array.from({ length: 200 }, (_, i) => `<p>Address line ${i} of the long form</p>`).join('')}<button>Add</button><p>or</p><button>Add</button>`); await open('/many');
  assert.match(await act('click "Add"'), /matches 2 places[^]*\[\d+ button "Add"\]\nor\n\[\d+ button "Add"\]/);
});

test('look shows a menu again that find did not show', async () => {
  page('/one', `${MENU}<h1>First article</h1>`); page('/two', `${MENU}<h1>Second article</h1>`);
  await open('/one'); await turbotab.call('open', { url: site.url + '/two', find: 'second' }); const text = await look(); assert.match(text, /Department number 7"/); assert.doesNotMatch(text, /lines as on the page before/);
});

test('act shows what changed when find has no match', async () => {
  page('/pay', `${Array.from({ length: 60 }, (_, i) => `<p style="margin:0;font-size:9px;line-height:9px">Line ${i} of the terms that everybody has to accept before paying</p>`).join('')}<button onclick="o.textContent='Card declined'">Buy</button><p id="o">Ready</p>`); await open('/pay');
  const answer = (await turbotab.call('act', { steps: 'click "Buy"', find: 'order confirmed' })).text; assert.match(answer, /Nothing on this page contains "order confirmed"/); assert.match(answer, /\+ Card declined/); assert.doesNotMatch(answer, /Line 3 of/);
});

test('find takes several texts at once', async () => {
  page('/plans', '<p>Intro</p><p>Free plan</p><p>Middle</p><p>More</p><p>Costs $5</p><p>End</p><p>Still near</p><p>Last</p>'); await open('/plans');
  const text = await look({ find: 'free | $' }); assert.match(text, /Free plan/); assert.match(text, /Costs \$5/); assert.doesNotMatch(text, /Last/);
  page('/bar', '<p>One</p><p>Two</p><p>a | b</p>'); await open('/bar'); assert.match(await look({ find: '|' }), /a \| b/);
});

test('a name that fits no control is refused with the closest ones', async () => {
  page('/close', `${LOG}<button onclick="L('SEARCHED')">Search all flights</button><button>Help</button>`); await open('/close');
  const answer = await act('click "Search flights"');
  assert.match(answer, /matches no control on this page/); assert.match(answer, /close to it is \[\d+ button "Search all flights"\]/); assert.doesNotMatch(answer, /Help"|SEARCHED/);
});

test('open and act can answer with only the lines that matter', async () => {
  page('/shop', `<title>Shop</title>${MENU}<h1>Lamp</h1><p>Made of brass</p><p>Price $30</p><p>Ships in 2 days</p><p>Returns are free</p><p>Questions</p><a href="/shop2">Next lamp</a>`);
  page('/shop2', `<title>Shop two</title>${MENU}<h1>Big lamp</h1><p>Made of steel</p><p>Price $45</p><p>Ships today</p>`);
  const opened = (await turbotab.call('open', { url: site.url + '/shop', find: 'price' })).text;
  assert.match(opened, /Shop\n[^\n]*\/shop\n/); assert.match(opened, /Price \$30/); assert.doesNotMatch(opened, /Department|Questions/);
  const acted = (await turbotab.call('act', { steps: 'click "Next lamp"', find: 'price | ships' })).text;
  assert.match(acted, /Done\./); assert.match(acted, /Price \$45/); assert.match(acted, /Ships today/); assert.doesNotMatch(acted, /Department/);
  assert.match(await act('wait 1'), /Department number 7"/, 'a page of which only some lines were shown is still new');
});

test('open and act show the page when nothing matches or a step fails', async () => {
  page('/plain', '<h1>Plain page</h1><p>Text</p>');
  const none = (await turbotab.call('open', { url: site.url + '/plain', find: 'zebra' })).text; assert.match(none, /Nothing on this page contains "zebra"/); assert.match(none, /# Plain page/);
  const failed = (await turbotab.call('act', { steps: 'click "Nowhere"', find: 'text' })).text; assert.match(failed, /Step 1 of 1 failed/);
});

test('a step can open a page, under the same rules as the open tool', async () => {
  page('/start', '<h1>Start</h1>'); page('/goal', '<h1>Goal</h1><button onclick="this.textContent=`Pressed`">Press me</button>'); await open('/start');
  assert.match(await act(`open ${site.url}/goal\nclick "Press me"`), /# Goal[^]*Pressed/);
  assert.match(await act('open http://192.168.77.1/'), /Step 1 of 1 failed/); assert.match(await act('open file:///etc/hosts'), /Step 1 of 1 failed/); assert.doesNotMatch(await look(), /localhost/);
});

test('groups of matching lines are kept apart', async () => {
  page('/groups', Array.from({ length: 30 }, (_, i) => `<p>${i % 10 ? 'Filler ' + i : 'Price ' + i}</p>`).join('')); await open('/groups');
  assert.match(await look({ find: 'price' }), /Price 0\nFiller 1\nFiller 2\n…\nFiller 8\nFiller 9\nPrice 10\nFiller 11\nFiller 12\n…/);
});

test('a field that an open dialog repeats means the one in front', async () => {
  page('/dialog', `${LOG}<input aria-label="City" style="position:absolute;left:40px;top:100px"><input aria-label="City" style="position:absolute;left:40px;top:2000px">
    <div role="dialog" style="position:fixed;inset:0;background:white"><input aria-label="City" oninput="L('DIALOG '+value)"></div>`);
  await open('/dialog'); assert.match(await act('type "City" Lyon'), /matches 3 places/, 'the dialog does not cover the field below the screen');
  page('/dialog2', `${LOG}<input aria-label="City" style="position:absolute;left:40px;top:100px" oninput="L('UNDER')"><div role="dialog" style="position:fixed;inset:0;background:white"><input aria-label="City" oninput="document.title='FRONT '+value"></div>`);
  await open('/dialog2'); assert.doesNotMatch(await act('type "City" Lyon'), /failed/); assert.match(await look(), /FRONT Lyon|="Lyon"/);
});

test('a chat box that lies over one of two matches does not choose the other', async () => {
  const remove = (n, top) => `<button onclick="L('REMOVED ${n}')" style="position:absolute;left:40px;top:${top}px;width:100px;height:30px">Remove</button>`;
  page('/chat', `${LOG}${remove(1, 100)}${remove(2, 300)}<div role="dialog" aria-label="Chat" style="position:fixed;left:0;top:250px;width:300px;height:200px;background:white">Ask us</div>`);
  await open('/chat'); const answer = await act('click "Remove"'); assert.match(answer, /matches 2 places/); assert.doesNotMatch(answer, /REMOVED/);
});

test('a chat box over the middle of a wide button does not count as an open dialog', async () => {
  page('/wide', `${LOG}<button onclick="L('PAGE SENT')" style="position:absolute;left:40px;top:300px;width:700px;height:40px">Send</button><div role="dialog" aria-label="Chat" style="position:fixed;left:300px;top:280px;width:200px;height:120px;background:white"><button onclick="L('CHAT SENT')">Send</button></div>`);
  await open('/wide'); const answer = await act('click "Send"'); assert.match(answer, /matches 2 places/); assert.doesNotMatch(answer, /SENT/);
});

test('a dialog built from web components still counts as the one in front', async () => {
  page('/parts', `${LOG}<button onclick="L('PAGE SAVED')" style="position:absolute;left:40px;top:20px">Save</button><div role="dialog" aria-modal="true" style="position:fixed;inset:0;background:white"><x-head></x-head><button onclick="document.title='DIALOG SAVED'" style="position:absolute;left:40px;top:300px">Save</button></div>
    <script>document.querySelector('x-head').attachShadow({ mode: 'open' }).innerHTML = '<div style="height:200px;background:#eee">Settings</div>'</script>`);
  await open('/parts'); assert.doesNotMatch(await act('click "Save"'), /failed/); assert.match(await look(), /DIALOG SAVED/);
});

test('of two links with the same name and address the one with words is clicked', async () => {
  const link = (words, does) => `<a href="/item"${words ? '' : ' aria-label="Lamp"'} style="display:inline-block;width:60px;height:20px" onclick="event.preventDefault();${does}">${words}</a>`;
  page('/icon', LOG + link('', "L('REMOVED')") + link('Lamp', "L('OPENED')")); await open('/icon'); assert.match(await act('click "Lamp"'), /matches 2 places/);
  page('/icon2', LOG + link('', "L(this.textContent||'ICON')") + link('Lamp', "L(this.textContent||'ICON')")); await open('/icon2'); assert.match(await act('click "Lamp"'), /\+ Lamp/);
});

test('the numbers of a refused name are shown when the controls stand on one line', async () => {
  page('/line', `${LOG}<p><button>Add</button> <button>Add</button></p>`); await open('/line'); assert.match(await act('click "Add"'), /matches 2 places[^]*\[\d+ button "Add"\] \[\d+ button "Add"\]/);
  page('/spaces', `${LOG}<button>Add to cart</button><p>or</p><button>Add to cart</button>`); await open('/spaces'); assert.match(await act('click "Add  to cart"'), /matches 2 places[^]*\[\d+ button "Add to cart"\]\nor\n/);
});

test('a covered link comes with its address', async () => {
  page('/covered', `<a href="/story">Long story</a><div style="position:fixed;inset:0;background:white">Please wait</div>`); await open('/covered');
  const answer = await act('click "Long story"'); assert.match(answer, /is covered by another element/); assert.match(answer, new RegExp(`the link leads to ${site.url}/story`));
});

test('find answers stay short when a word is everywhere on the page', async () => {
  page('/prices', Array.from({ length: 400 }, (_, i) => `<p>Lamp number ${i} for the living room</p><p>$${i}</p>`).join('')); 
  const answer = (await turbotab.call('open', { url: site.url + '/prices', find: '$' })).text;
  assert.match(answer, /The first \d+ of 400 lines containing "\$"\. Use a more specific text/); assert.ok(answer.length < 6000, `${answer.length} bytes`); assert.match(answer, /Lamp number 0/);
  assert.match(await look({ find: '$399' }), /Lamp number 399/);
});

test('find reads a sentence on through its links and buttons', async () => {
  page('/status', '<p>The <a href="/a">client error response</a> status code says that <a href="/b">the server</a>, or <button>Retry</button> it, is wrong</p><p>Other</p>');
  const text = (await turbotab.call('open', { url: site.url + '/status', find: 'Response status code says that the server, or retry it' })).text;
  assert.match(text, /Lines containing/); assert.match(text, /The \[\d+ link "client error response"\] status code/, 'the answer keeps the numbers');
  assert.match(await look({ find: 'response the server' }), /Nothing on this page contains/);
  page('/words', '<meta charset="utf-8"><p>Read (<a href="/a">Ada</a>)\'s letters</p><p>Письмо <a href="/a">Анна</a> писала</p><p><a href="/a">東京</a>の天気</p><p>Risk 1.4 [95 % CI 1.1 to 1.8] in adults</p>'); await open('/words');
  for (const find of ["(Ada)'s letters", 'Анна писала', '東京の天気']) assert.match(await look({ find }), /Lines containing/, find);
  assert.match(await look({ find: 'risk 1.4 in adults' }), /Nothing on this page contains/, 'brackets of the page stay');
  page('/apart', '<p>Go the <a href="/a">red car</a> way</p>'); await open('/apart'); assert.match(await look({ find: 'go there' }), /Nothing on this page contains/, 'words do not grow together');
});

test('a long text is cut after a whole line, because half a price looks like a price', async () => {
  const rows = Array.from({ length: 1500 }, (_, i) => `Row ${i} | ${i}.25 | ${1000 + i}`), row = /^Row (\d+) \| \1\.25 \| 1\d{3}$/;
  page('/prices', `<table>${rows.map(r => `<tr>${r.split(' | ').map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</table>`); await open('/prices');
  const shown = (await look({ all: true })).split('\n').filter(l => l.startsWith('Row ')); assert.ok(shown.length > 100); for (const l of shown) assert.match(l, row);
  const seen = []; for (let from = 0; from !== undefined;) { const { text } = await turbotab.call('read', { from }); seen.push(...text.split('\n').filter(l => l.startsWith('Row '))); from = text.match(/Continue with from (\d+)/)?.[1]; if (from) from = +from; }
  assert.deepEqual(seen, rows);
  page('/letter', `<h1>Letter</h1><p>${'All of this is one paragraph. '.repeat(700)}</p>`); await open('/letter');
  for (const text of [await look({ all: true }), (await turbotab.call('read', {})).text]) assert.ok(text.length > 13_000, `${text.length} bytes`);
});

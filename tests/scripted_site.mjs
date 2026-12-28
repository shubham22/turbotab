// A small web site whose pages each test writes itself, and a Chrome with a few extra flags.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { chmodSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startTurboTab, TURBOTAB } from '../bench/turbotab_client.mjs';

export const sleep = ms => new Promise(r => setTimeout(r, ms));

/** Starts a site on 127.0.0.1. `pages[path]` is HTML, or a function of the request and response. */
export async function startScriptedSite() {
  const pages = {}, hits = [];
  const server = createServer((req, res) => {
    const path = req.url.split('?')[0], page = pages[path]; if (path !== '/favicon.ico') hits.push(req.url);
    if (typeof page === 'function') return page(req, res);
    res.writeHead(page === undefined ? 404 : 200, { 'content-type': path.endsWith('.js') ? 'text/javascript' : 'text/html; charset=utf-8', 'access-control-allow-origin': '*' }).end(page ?? '<h1>Nothing here</h1>');
  });
  server.on('upgrade', (req, socket) => {
    hits.push(req.url); socket.on('error', () => {});
    const accept = createHash('sha1').update(req.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
    socket.write(Buffer.concat([Buffer.from([0x81, 9]), Buffer.from('WS-SECRET')]));
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();
  return { pages, hits, port, url: `http://127.0.0.1:${port}`, otherUrl: `http://localhost:${port}`, close: () => { server.closeAllConnections(); server.close(); } };
}

/** Runs a single command such as `turbotab look URL`, with `steps` as its input. */
export const runSingleCommand = (args, steps = '') => new Promise(done => {
  const child = spawn(TURBOTAB, args, { stdio: ['pipe', 'pipe', 'pipe'] }), said = { code: null, out: '', err: '' };
  child.stdout.on('data', d => { said.out += d; }); child.stderr.on('data', d => { said.err += d; }); child.on('close', code => done({ ...said, code })); child.stdin.end(steps);
});

/** Runs `body` with its own TurboTab and always stops it. Returns once TurboTab is gone, also when `body` killed it. */
export async function withTurboTab(args, env, body) {
  const turbotab = startTurboTab(args, env), { child } = turbotab;
  try { return await body(turbotab); } finally { if (child.exitCode === null && child.signalCode === null) await (child.killed ? new Promise(gone => child.on('exit', gone)) : turbotab.stop()); }
}

/** A program that starts the test browser with one more resolver rule or flag, for `TURBOTAB_BROWSER`. */
export function browserWith({ resolverRule = '', flag = '' }) {
  const dir = mkdtempSync(join(tmpdir(), 'turbotab-test-')), path = join(dir, 'chrome');
  process.on('exit', () => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(path, `#!/bin/sh
for a; do shift; case "$a" in --host-resolver-rules=*) a="$a${resolverRule && ' , ' + resolverRule}";; esac; set -- "$@" "$a"; done
exec "${process.env.TURBOTAB_BROWSER}" ${flag} "$@"
`);
  chmodSync(path, 0o755);
  return path;
}

/** The host names that Chrome looked up, from the text of its `--log-net-log` file. Every connection to a name starts with one, also when no request follows. */
export function namesLookedUpInNetLog(text) {
  const [head, ...lines] = text.split('\n'), lookup = JSON.parse(head.replace(/,\s*$/, '') + '}').constants.logEventTypes.HOST_RESOLVER_MANAGER_REQUEST;
  return [...new Set(lines.filter(l => l.includes(`"type":${lookup}`)).map(l => /"host":"(?:https?:\/\/)?([^":/]+)/.exec(l)?.[1]).filter(Boolean))];
}

/** The part of an answer that TurboTab says in its own words, outside the fence around page text. */
export const turboTabsOwnWords = text => text.replace(/<page (\w+)>[^]*<\/page \1>/, '');

/** A page answer that offers `body` as a file called `name`. */
export const attachment = (name, body, header = `filename="${name}"`) => (req, res) => res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-disposition': 'attachment; ' + header }).end(body);

/** The names of the saved files that an answer lists. They always stand inside the fence around page text. */
export const savedNames = text => { assert.doesNotMatch(turboTabsOwnWords(text), /saved file/); return [...text.matchAll(/^saved file "([^"]+)" \(\d+ bytes\)/gm)].map(m => m[1]); };

/** A new folder of one test file with a TurboTab that saves files in it. TurboTab hides its own folder there while it runs. */
export function startDownloads(prefix) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), prefix))), inbox = join(root, 'inbox'), turbotab = startTurboTab(['--allow-private', '127.0.0.1', '--downloads', inbox]); let folders = 0;
  return {
    root, inbox, turbotab, act: steps => turbotab.call('act', { steps }), newFolder: () => join(root, 'folder-' + ++folders), contentOf: name => readFileSync(join(inbox, name), 'utf8'),
    async stop() { await turbotab.stop(); rmSync(root, { recursive: true, force: true }); },
  };
}
export const wholeFiles = folder => readdirSync(folder).filter(name => !name.startsWith('.'));
export const hiddenFolders = folder => readdirSync(folder).filter(name => name.startsWith('.'));

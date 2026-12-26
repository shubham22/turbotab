// The installer runs in an empty home folder. Fake `curl`, `uname` and `claude` commands stand in for the internet, the system and Claude Code.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..'), version = execFileSync(join(root, 'turbotab'), ['version']).toString().trim().split(' ')[1];
const system = process.platform === 'darwin' ? 'darwin-arm64' : process.arch === 'arm64' ? 'linux-arm64' : 'linux-x86_64', name = `turbotab-${version}-${system}`;

const folders = new Set();
after(() => { for (const f of folders) rmSync(f, { recursive: true, force: true }); });

const installer = readFileSync(join(root, 'release/install_turbotab.sh'), 'utf8');
/** Runs the installer with a release that holds the current build, or `released` instead of it. `commands` maps the name of a fake command to its shell script. */
function runInstaller({ commands = {}, checksums, released, script = installer, browser = process.env.TURBOTAB_BROWSER, variables = {} } = {}, folder = mkdtempSync(join(tmpdir(), 'turbotab-install-'))) {
  folders.add(folder);
  const [home, bin, web] = ['home', 'bin', 'web'].map(d => join(folder, d)), packed = join(web, `${name}.tar.gz`); for (const d of [home, bin, join(web, name)]) mkdirSync(d, { recursive: true });
  cpSync(join(root, 'turbotab'), join(web, name, 'turbotab')); if (released) writeFileSync(join(web, name, 'turbotab'), released);
  execFileSync('tar', ['-czf', packed, name], { cwd: web });
  writeFileSync(`${packed}.sha256`, checksums ?? `${createHash('sha256').update(readFileSync(packed)).digest('hex')}  ${name}.tar.gz\n`);
  const all = { curl: `for url; do :; done; echo "$url" >> "${folder}/urls"; cp "${web}/$(basename "$url")" .`, claude: `echo "$*" >> "${folder}/claude"`, ...commands };
  for (const [command, script] of Object.entries(all)) { rmSync(join(bin, command), { force: true }); if (script) { writeFileSync(join(bin, command), `#!/bin/sh\n${script}\n`); chmodSync(join(bin, command), 0o755); } }
  // The script comes through a pipe, as it does after `curl | sh`.
  const run = spawnSync('/bin/sh', { input: script, cwd: folder, env: { HOME: home, PATH: `${bin}:/usr/bin:/bin:/usr/sbin:/sbin`, TMPDIR: folder, TURBOTAB_BROWSER: browser, ...variables }, encoding: 'utf8' });
  const said = file => existsSync(join(folder, file)) ? readFileSync(join(folder, file), 'utf8') : '';
  return { ...run, folder, program: join(home, '.local/bin/turbotab'), urls: said('urls'), claude: said('claude') };
}

test('the installer downloads the release, connects Claude Code and starts Chrome, and can run again', () => {
  const first = runInstaller(); assert.equal(first.status, 0, first.stderr);
  assert.equal(execFileSync(first.program, ['version']).toString().trim(), `turbotab ${version}`);
  assert.match(first.urls, new RegExp(`^https://github\\.com/shubham22/turbotab/releases/download/v${version}/${name}\\.tar\\.gz$`, 'm'));
  assert.equal(first.claude, `mcp add --scope user turbotab -- ${first.program} mcp\n`);
  assert.match(first.stdout, /every new session[^]*is ready after/);
  const again = runInstaller({ commands: { claude: 'echo "MCP server turbotab already exists in user config" >&2; exit 1' } }, first.folder);
  assert.equal(again.status, 0, again.stderr); assert.match(again.stdout, /already has an entry for TurboTab.*mcp remove --scope user turbotab/);
  assert.equal(existsSync(first.program + '.new'), false);
});

test('the installer finds the Claude Code of the desktop app, which is not on the PATH', () => {
  const folder = mkdtempSync(join(tmpdir(), 'turbotab-install-')), app = join(folder, 'Claude App'); writeFileSync(app, `#!/bin/sh\necho "$*" >> "${folder}/claude"\n`); chmodSync(app, 0o755);
  const { status, claude, program } = runInstaller({ commands: { claude: '' }, variables: { CLAUDE_CODE_EXECPATH: app } }, folder);
  assert.equal(status, 0); assert.equal(claude, `mcp add --scope user turbotab -- ${program} mcp\n`);
});

test('the installer prints the entry for other clients when it does not find Claude Code', () => {
  const { status, stdout, program } = runInstaller({ commands: { claude: '' } }); assert.equal(status, 0);
  assert.match(stdout, /not connected yet\. To connect it, paste the prompt from \S+turbotab#let-claude-set-it-up into Claude Code or into the Code tab/);
  assert.deepEqual(JSON.parse(stdout.match(/^\{.*\}$/m)[0]), { mcpServers: { turbotab: { command: program, args: ['mcp'] } } });
});

test('the installer stops before it changes anything when the download or the system is wrong', () => {
  const wrongSums = ['', '<html>Not found</html>\n', `${'0'.repeat(64)}  ${name}.tar.gz\n`].map(checksums => [/checksum/, { checksums }]);
  for (const [why, options] of [...wrongSums, [/download of .* failed/, { commands: { curl: 'exit 22' } }], [/and this is FreeBSD amd64/, { commands: { uname: 'echo FreeBSD amd64' } }]]) {
    const { status, stderr, program, claude } = runInstaller(options);
    assert.equal(status, 1); assert.match(stderr, /^TurboTab was not installed, because /m); assert.match(stderr, why); assert.equal(existsSync(program), false); assert.equal(claude, '');
  }
});

test('the installer says so when it cannot write to the folder', () => {
  const folder = mkdtempSync(join(tmpdir(), 'turbotab-install-')), home = join(folder, 'home'); mkdirSync(home); writeFileSync(join(home, '.local'), 'a file where the folder belongs');
  const { status, stderr, claude } = runInstaller({}, folder);
  assert.equal(status, 1); assert.match(stderr, /^TurboTab was not installed, because it cannot write to .*\/home\/\.local\/bin\.$/m); assert.equal(claude, '');
});

test('the installer says what to do when Chrome does not start', () => {
  const { status, stderr, program } = runInstaller({ browser: '/no/browser/here' });
  assert.equal(status, 1); assert.match(stderr, /TurboTab is installed, but it cannot start Chrome yet\. To see why, run ".*turbotab" doctor\. If Google Chrome is missing, get it/); assert.equal(existsSync(program), true);
});

test('the installer keeps the older TurboTab when the new one does not run on this system', () => {
  const folder = mkdtempSync(join(tmpdir(), 'turbotab-install-')), older = join(folder, 'home/.local/bin/turbotab'); mkdirSync(dirname(older), { recursive: true }); writeFileSync(older, 'older');
  const { status, stderr, claude } = runInstaller({ released: '#!/bin/sh\necho "GLIBC_2.34 not found" >&2; exit 1\n' }, folder);
  assert.equal(status, 1); assert.match(stderr, /^TurboTab was not installed, because it does not run on this system, which answered: GLIBC_2\.34 not found\./m);
  assert.equal(readFileSync(older, 'utf8'), 'older'); assert.equal(existsSync(older + '.new'), false); assert.equal(claude, '');
  assert.match(runInstaller({ released: '#!/bin/sh\nexit 1\n' }, folder).stderr, /which answered: nothing\.$/m);
  rmSync(older); mkdirSync(older); assert.match(runInstaller({}, folder).stderr, /turbotab is a folder/); assert.equal(existsSync(join(older, 'turbotab.new')), false);
});

test('the installer ends with the command to run when Claude Code does not add TurboTab', () => {
  const { status, stderr, program } = runInstaller({ commands: { claude: 'echo "error: unknown option" >&2; exit 1' } });
  assert.equal(status, 1); assert.match(stderr, /did not add it and answered: error: unknown option\n/); assert.match(stderr, /claude" mcp add --scope user turbotab -- ".*" mcp\n$/); assert.equal(existsSync(program), true);
});

test('an installer that was cut off runs nothing', () => {
  const folder = mkdtempSync(join(tmpdir(), 'turbotab-install-')), log = `echo ran >> "${folder}/urls"`;
  for (let tenths = 1; tenths < 10; tenths++) assert.equal(runInstaller({ script: installer.slice(0, installer.length * tenths / 10), commands: { curl: log, uname: log, mktemp: log } }, folder).urls, '');
});

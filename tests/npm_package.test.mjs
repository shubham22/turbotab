// The start script of the npm package runs through a link, as npm sets it up. Small scripts stand in for the programs and for the commands that describe the computer.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..'), folder = mkdtempSync(join(tmpdir(), 'turbotab npm '));
after(() => rmSync(folder, { recursive: true, force: true }));

const commands = join(folder, 'bin'), installed = join(folder, 'node_modules/turbotab'), script = (file, text) => writeFileSync(file, `#!/bin/sh\n${text}\n`, { mode: 0o755 });
for (const system of ['darwin-arm64', 'linux-arm64', 'linux-x86_64']) {
  mkdirSync(join(installed, 'programs', system), { recursive: true });
  script(join(installed, 'programs', system, 'turbotab'), `echo ${system} $PPID; printf '%s\\n' "$@"; cat; exit 7`);
}
cpSync(join(root, 'release/npm_package/start_turbotab.sh'), join(installed, 'start_turbotab.sh'));
mkdirSync(commands); symlinkSync('../node_modules/turbotab/start_turbotab.sh', join(commands, 'turbotab'));

/** Runs `turbotab mcp --only "a b"` on a computer that answers `uname -sm`, `sysctl -n hw.optional.arm64`, `sw_vers -productVersion` and `getconf GNU_LIBC_VERSION` like this. */
function startPackagedTurboTab(uname, { sysctl = 'exit 1', sw_vers = 'exit 1', getconf = 'exit 1' } = {}) {
  for (const [command, answer] of Object.entries({ uname: `echo ${uname}`, sysctl, sw_vers, getconf })) script(join(commands, command), answer);
  return spawnSync('turbotab', ['mcp', '--only', 'a b'], { env: { PATH: `${commands}:/usr/bin:/bin` }, input: 'standard input', encoding: 'utf8' });
}

test('the npm package starts the program for this system and passes arguments, input and exit code on', () => {
  const mac = { sysctl: 'echo 1', sw_vers: 'echo 15.0' }, linux = { getconf: 'echo glibc 2.36' };
  for (const [system, ...computer] of [['darwin-arm64', 'Darwin arm64', mac], ['darwin-arm64', 'Darwin x86_64', mac], ['linux-x86_64', 'Linux x86_64', linux], ['linux-arm64', 'Linux aarch64', linux]]) {
    const { status, stdout, stderr } = startPackagedTurboTab(...computer);
    // The program is a direct child of this test, so no shell stays in memory in between.
    assert.equal(stdout, `${system} ${process.pid}\nmcp\n--only\na b\nstandard input`); assert.equal(status, 7); assert.equal(stderr, '');
  }
});

test('the npm package says why it cannot start', () => {
  const intelMac = /because it needs a Mac with Apple silicon\./;
  for (const [why, ...computer] of [[intelMac, 'Darwin x86_64'], [intelMac, 'Darwin x86_64', { sysctl: 'echo 0' }], [/because it needs macOS 15 or newer\./, 'Darwin arm64', { sysctl: 'echo 1', sw_vers: 'echo 14.7.1' }], [/it needs glibc 2\.34 or newer, which Alpine Linux does not have\./, 'Linux aarch64'], [/and this is FreeBSD amd64\./, 'FreeBSD amd64']]) {
    const { status, stdout, stderr } = startPackagedTurboTab(...computer);
    assert.equal(status, 1); assert.equal(stdout, ''); assert.match(stderr, /^TurboTab cannot start, because [^\n]*\n$/); assert.match(stderr, why);
  }
});

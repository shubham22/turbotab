// The shell command an agent uses. It passes one command to agent_browser_session.mjs and prints the answer.
// The input of a tool is JSON on the command line. `-` in its place, or a heredoc without it, gives the JSON on standard input.
import { fstatSync } from 'node:fs';
import { connect } from 'node:net';

const [socket, name, json] = process.argv.slice(2);
// A shell hands over a heredoc as a file. An open terminal or pipe without data would never end, so only `-` reads those.
const hasHeredoc = json === undefined && fstatSync(0, { throwIfNoEntry: false })?.isFile();
let text = json ?? '';
if (json === '-' || hasHeredoc) { text = ''; for await (const part of process.stdin) text += part; }
let input = {};
try { input = text.trim() ? JSON.parse(text) : {}; } catch (e) { console.log('The input is not valid JSON: ' + e.message); process.exit(); }
const connection = connect(socket, () => connection.end(JSON.stringify({ name, input })));
connection.pipe(process.stdout); connection.on('error', e => console.log('The browser session is gone: ' + e.message));

# TurboTab

TurboTab is a fast, locked-down browser for AI agents. It drives headless Chrome over a private pipe and gives an agent six tools over the Model Context Protocol (MCP).

An agent can send a whole form as one call. TurboTab runs the steps, waits for the requests and short timers they start, and returns only the lines that changed. It blocks private networks by default, and it can type a password without showing it to the agent. It reads PDFs like web pages, and it saves and uploads files once you name a folder for them.

TurboTab is a single binary of 1.4 MB, written in [Blood](https://github.com/anomalyco/blood). It uses about 5.5 MB of memory, not counting Chrome, and is MIT licensed.

## Quick start

You need [Google Chrome](https://www.google.com/chrome) or Chromium on one of these systems.

- A Mac with Apple silicon and macOS 15 or newer.
- Linux on x86_64 or arm64 with glibc 2.34 or newer, such as Debian 12, Ubuntu 22.04 or Amazon Linux 2023.

TurboTab does not run on Windows or on Macs with an Intel processor.

### Let Claude set it up

Paste this into [Claude Code](https://code.claude.com/docs/en/overview), in a terminal or in the Code tab of the Claude desktop app. Other agents that support MCP and can run commands on your computer work too.

```text
Add the TurboTab MCP server from https://github.com/shubham22/turbotab to this app, then use it to open example.com.
```

Then start a new session and ask for what you need.

```text
Use TurboTab to open Hacker News and tell me which three stories have the most comments.
```

### Set it up yourself

```sh
curl -fsSL https://github.com/shubham22/turbotab/releases/latest/download/install_turbotab.sh | sh
```

This command runs [install_turbotab.sh](release/install_turbotab.sh) from the latest release. The script downloads TurboTab for your system, compares the checksum and puts TurboTab into `~/.local/bin`. If it finds Claude Code, it adds TurboTab there for all your folders. Then it checks that Chrome starts. It needs no administrator rights. Run the command again to update TurboTab.

A terminal does not find the Claude Code that comes with the Claude desktop app. If you use that app, paste the prompt above into its Code tab instead.

Other MCP clients need this entry in their configuration, with the full path of your home folder.

```json
{ "mcpServers": { "turbotab": { "command": "/Users/you/.local/bin/turbotab", "args": ["mcp"] } } }
```

If you have Node, such a client can also start TurboTab from [npm](https://www.npmjs.com/package/turbotab), without the installer and without the path of your home folder.

```json
{ "mcpServers": { "turbotab": { "command": "npx", "args": ["-y", "turbotab", "mcp"] } } }
```

npm then keeps running next to TurboTab, which takes about 100 MB of memory and adds about 0.2 s to every start. The installer avoids both. npx starts the newest version each time, unless you have installed the package yourself or name a version, as in `turbotab@0.5.0`.

If TurboTab does not find Chrome, set `TURBOTAB_BROWSER` to its path. For an agent, add `"--browser", "/path/to/chrome"` to the `args` of the entry instead. On Ubuntu, install Google Chrome, because Ubuntu's own Chromium is a snap package that we have not tested. Apple has not notarized TurboTab, so macOS blocks a copy that you download with a web browser. The installer and a [build from source](#build-from-source) are not affected.

TurboTab also works from a shell. `run` reads its steps from standard input. A command ends with exit code 1 if it fails, also if only a step fails or a file does not arrive.

```sh
~/.local/bin/turbotab look https://news.ycombinator.com
~/.local/bin/turbotab read https://en.wikipedia.org/wiki/Web_browser
printf 'click "Learn more"\n' | ~/.local/bin/turbotab run https://example.com
```

### Run in a container

TurboTab runs next to Chromium in the same container. It opens no network connection itself, so it cannot drive a browser on another machine. Put the Linux `turbotab` next to this Dockerfile.

```dockerfile
FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates chromium
RUN useradd --create-home agent
COPY turbotab /usr/local/bin/turbotab
USER agent
ENTRYPOINT ["turbotab"]
```

TurboTab never turns off Chrome's sandbox. Chrome cannot build that sandbox as root or under Docker's default security profile. The image above therefore uses a normal user, and the command below uses the [profile that Playwright publishes](https://github.com/microsoft/playwright/blob/main/utils/docker/seccomp_profile.json). It adds the three system calls that the sandbox needs to Docker's own profile. `--init` removes Chrome processes that have ended.

```sh
curl -fsSLO https://raw.githubusercontent.com/microsoft/playwright/main/utils/docker/seccomp_profile.json
docker build -t turbotab .
docker run --rm --init --security-opt seccomp=seccomp_profile.json turbotab doctor
```

To serve an agent over MCP, add `-i` and replace `doctor` with `mcp`.

Ubuntu 23.10 and newer also restrict the sandbox outside of containers. If `doctor` fails there, follow [Chromium's instructions](https://chromium.googlesource.com/chromium/src/+/main/docs/security/apparmor-userns-restrictions.md).

### Build from source

You also need [Blood](https://github.com/anomalyco/blood#get-started). TurboTab pins the Blood version it builds with, and Blood downloads that version if you have another one.

```sh
git clone https://github.com/shubham22/turbotab && cd turbotab
blood build -o turbotab
```

## What the agent sees

`open` returns the visible text of a page and puts a number on each control.

```text
<page 8991a298>
Checkout
https://shop.example/checkout

# Checkout
[1 textbox "Full name"]
[2 textbox "Email" email]
[3 textbox "Street"]
[4 textbox "City"]
[5 select "Country" ="Choose" options: Choose|Canada|France|India|United States]
[6 textbox "Delivery date" date]
[7 radio "Standard" checked]
[8 radio "Express"]
[9 checkbox "I accept the terms"]
[10 button "Place order"]
</page 8991a298>
```

The agent sends every step it is sure of in one `act` call. It can name a control by its number or its label.

```text
type "Full name" Ada Lovelace
type "Email" ada@example.com
type "Street" 12 Analytical Way
type "City" London
select "Country" Canada
click "I accept the terms"
click "Place order"
```

TurboTab waits for the page to settle and returns a diff.

```text
Done.
<page 40887236>
+ ! Order 1001 placed for Ada Lovelace
- 10 lines are gone
</page 40887236>
```

When the agent knows what it is looking for, `find` returns only the matching lines. This single `act` call opens a page, changes a filter and returns the result.

```json
{ "steps": "open https://github.com/trending\nclick \"Date range: Today\"\nclick \"This week\"", "find": "stars this week" }
```

When a page repeats the menu of the previous page, TurboTab replaces it with one line. The agent can still click those controls by name.

| Tool | What it does |
|---|---|
| `open` | Opens a URL and returns the visible text of the page or the PDF |
| `act` | Runs up to 50 steps and returns what changed. Steps click, double-click, drag, type, fill in secrets, select, press keys, scroll, hover, wait, open URLs, go back or forward, reload and answer dialogs. With a [folder for files](#save-and-upload-files) they also upload files and save the one that a tab shows |
| `look` | Returns the part of the page near the viewport again. With `all`, it covers the whole page from the top, up to 14 KB |
| `read` | Returns the main text of an article or table without controls, up to 14 KB at a time |
| `shot` | Takes a JPEG screenshot of the viewport |
| `tabs` | Lists, switches and closes tabs |

`open`, `act` and `look` accept `find`. It searches the whole page and returns the lines that contain a text, or any of several texts separated by `|`, as in `price | shipping`.

A chart or a map that a page draws on a `<canvas>` has no controls with numbers. The agent takes a screenshot of it and clicks a place in the picture, as in `click 640,300`.

An answer holds at most 14 KB of page text, so that one long page does not fill the context of the model. When TurboTab cuts an answer, it says how much is left. Start TurboTab with `--no-answer-limit` if your agent should get long pages whole.

At the start of each session, TurboTab tells the agent to use it for opening websites, reading pages and filling in forms. Claude Code, Codex and VS Code pass this instruction on to the model.

## Limit what an agent can reach

TurboTab treats every page as hostile. By default it keeps pages away from your machine and your private network. These options narrow or widen that.

| Option | Effect |
|---|---|
| `--only HOST` | The browser reaches only this host. Repeat it for more hosts, and write `*.example.com` for subdomains. A private host on this list needs no `--allow-private` |
| `--allow-private HOST` | Allows a private address, such as `localhost` |
| `--secret NAME@HOST` | Lets the agent type the environment variable `NAME` into pages on `HOST` without seeing it. The value must have at least 8 characters |
| `--downloads DIR` | Saves the files that pages offer in the folder `DIR`. Without it every download is blocked |
| `--uploads DIR@HOST` | Lets the agent upload files from the folder `DIR` to pages on `HOST`. Repeat it for more folders and hosts |
| `--no-answer-limit` | Sends long pages whole instead of 14 KB per answer |
| `--browser PATH` | Runs this Chrome. The variable `TURBOTAB_BROWSER` does the same |
| `--show` | Shows the browser window |

Run this command in the folder in which your agent works. In that folder it replaces the entry of the installer and gives Claude Code one shop and one password. The password comes from the variable `SHOP_PASSWORD` in your shell, and Claude Code saves it in its configuration file. If you added TurboTab in that folder before, run `claude mcp remove --scope local turbotab` first.

```sh
claude mcp add turbotab -e SHOP_PASSWORD="$SHOP_PASSWORD" -- ~/.local/bin/turbotab mcp --only shop.example --only "*.shop.example" --secret SHOP_PASSWORD@shop.example
```

In other MCP clients the options go into `args` and the password into `env`.

[SECURITY.md](SECURITY.md) explains each protection and what it does not cover.

## Save and upload files

By default a page can neither save a file on your computer nor get one from it. If your agent needs files, name one folder for each direction. The folder for uploads must exist, and TurboTab makes the one for downloads if the folder above it exists. Run these commands in the folder in which your agent works. If you added TurboTab there before, run `claude mcp remove --scope local turbotab` first and repeat your other options in the new command.

```sh
mkdir -p ~/agent-uploads
claude mcp add turbotab -- ~/.local/bin/turbotab mcp --downloads ~/agent-downloads --uploads ~/agent-uploads@shop.example
```

TurboTab saves the files that a page offers. It puts a number in front of the name, never writes over another file and tells the agent what it saved, as in `saved file "1-invoice.pdf" (48213 bytes)`. The agent opens saved files with its own tools.

The step `save` keeps the PDF, picture or text file that a tab shows. Chrome asks the site again for a picture or a text, and also for a PDF that the site does not let it keep. TurboTab tells the agent when that picture or text comes back with another size, and it keeps nothing but a PDF in place of a PDF. It does not notice other changes, so a saved file can differ from what the tab shows.

The step `upload "Resume" resume.pdf` puts a file into a file field, and `upload 12 front.jpg | back.jpg` puts in two. The agent can upload only the files that lie directly in the folder, and only to the host that you named for it. Hidden files, links and subfolders do not count. Name the exact host without a port. `shop.example` does not cover `www.shop.example`, and `*.shop.example` covers every subdomain. The page must use https, unless its host is private, such as `localhost`.

TurboTab does not check what is in a file. Use folders that hold nothing else and lie outside your projects, and treat a saved file like one from a stranger.

## Keep a login

By default TurboTab starts with an empty profile and deletes it at the end. When a site needs a login, sign in once yourself with `turbotab login`. It opens a browser window and saves the login in the folder that you name.

```sh
~/.local/bin/turbotab login https://shop.example/login --profile ~/.turbotab-shop --only shop.example --only "*.shop.example"
```

Close the window when you are signed in. This command lets the agent start signed in, in the folder in which you run it.

```sh
claude mcp add turbotab -- ~/.local/bin/turbotab mcp --profile ~/.turbotab-shop
```

The first `turbotab login` into a folder needs at least one `--only`, and the folder keeps that list. Every later run with the folder reaches only those hosts. A run can name fewer hosts with its own `--only`. Only `turbotab login` can add one.

Many sites load their sign-in form or their scripts from another host. While the window is open, TurboTab prints the hosts that a page could not reach, and you can add the ones that the site needs. It does not see hosts that only a background worker of the page asks for. Some sites refuse a sign-in in an automated browser, and TurboTab does not hide that it is one.

One TurboTab at a time can use a folder. You can copy it to another computer or into a container that has no display. The folder works like a password, because whoever can read it is signed in as you.

## Results

We compared TurboTab with five other browser tools on December 25, 2026, on an Apple M5 Pro. Every tool drove the same headless Chromium 149. No model took part in the first two tests.

### Live websites

Each tool performed one short task on each of 17 public websites, 5 times. The tasks send a form, search or follow a link. Ten of the websites are real ones, such as Wikipedia, Hacker News and GitHub. The other seven are made for practice.

An answer that comes too early to hold the result costs the agent a second look, and with it another turn of its model. We counted the runs that needed no second look.

| Tool | No second look needed | Time for all 17 tasks |
|---|---|---|
| TurboTab | 80 of 85 runs | 23 s |
| Stagehand 4.5.0, waits for a quiet network | 80 of 85 runs | 43 s |
| agent-browser 0.45.1, waits for a quiet network | 80 of 85 runs | 62 s |
| Browser Use 1.0.12 | 70 of 85 runs | 31 s |
| chrome-devtools-mcp 1.17.0 | 65 of 85 runs | 26 s |
| Playwright MCP 0.0.88 | 60 of 85 runs | 28 s |
| agent-browser 0.45.1 | 59 of 85 runs | 22 s |
| Playwright MCP 0.0.88, no waits | 50 of 85 runs | 27 s |
| Stagehand 4.5.0 (Browserbase) | 33 of 85 runs | 18 s |

TurboTab needed a second look on one website, which waits 5 s before it shows its result. Every tool needed one there.

Stagehand and agent-browser leave the waiting to your code, so we also measured them with their own wait for a quiet network. With that wait they need as few second looks as TurboTab, and take 1.9 and 2.7 times as long. Without it they take less time than TurboTab, but Stagehand needed a second look in 52 of 85 runs and agent-browser in 26. In 12 runs of Stagehand the result had not come after 8 s, so our script loaded the page again and repeated the steps. The 18 s leave out the waits of our script.

We chose the tasks ourselves and fixed one bug in TurboTab that they showed. [bench/README.md](bench/README.md#live-websites) has the rules, the result for every website and the limits of this test.

### Cold start and a long page

A cold start goes from starting the tool to the text of the first page. For the long page, every tool sent all 5,000 rows of a table in one answer. Both pages came from a local server.

| Tool | Cold start | 5,000 rows in one answer | Size of that answer |
|---|---|---|---|
| TurboTab | 522 ms | 145 ms | 279 KB |
| Playwright MCP 0.0.88, no waits | 602 ms | 424 ms | 1.5 MB |
| Playwright MCP 0.0.88 | 606 ms | 430 ms | 1.5 MB |
| chrome-devtools-mcp 1.17.0 | 783 ms | 2.1 s | 815 KB |
| agent-browser 0.45.1 | 786 ms | 2.1 s | 1.3 MB |
| Stagehand 4.5.0 (Browserbase) | 854 ms | 2.4 s | 1.2 MB |
| Browser Use 1.0.12 | 898 ms | 9.7 s | 244 KB |

TurboTab was the fastest in both. Browser Use sent the smallest answer. By default, TurboTab and Browser Use send less of a long page. TurboTab cuts an answer after 14 KB, and Browser Use prints up to 3,000 characters.

[bench/README.md](bench/README.md) also has three tasks on a local website, on which Stagehand is as fast as TurboTab, and the memory and size of each tool.

### With a model

On December 24, 2026 we ran 48 tasks of [WebVoyager](https://github.com/MinorJerry/WebVoyager), an academic benchmark that Browser Use and other browser companies report scores on. Every tool had the same model and the same judge, and TurboTab had not been tuned on these tasks. The last three rows come from a test without a model on the same day. TurboTab was a build from before version 0.1.0 in both.

| | TurboTab | Browser Use 1.0.12 | Playwright MCP 0.0.88 |
|---|---|---|---|
| Tasks solved, out of 48 | 42 | 40 | 41 |
| Full time with the model, 36 tasks that all three solved | 538 s | 1,118 s | 1,181 s |
| Tool calls, same 36 tasks | 220 | 184 | 248 |
| Text sent to the model, same 36 tasks | 567 KB | 266 KB | 387 KB |
| Opening a live page until the needed text is there, median of 39 pages | 1.1 s | 1.4 s | 1.8 s |
| First answer had that text | 111 of 117 loads | 102 of 117 loads | 100 of 117 loads |
| Text never came within 15 s | 3 of 117 loads | 0 of 117 loads | 0 of 117 loads |

All three tools solve about the same number of tasks, and a gap of two tasks can be chance at this size. TurboTab and Browser Use also open pages about equally fast. The agent still finished these tasks in half the time with TurboTab, mostly because it added much longer pauses with the other two tools. An agent that pauses less could close much of that gap. Browser Use sent the least text.

[bench/webvoyager](bench/webvoyager/README.md) has the method, every verdict, 60 earlier tasks and the limits of this test.

## How it gets fast

TurboTab tracks what each step starts instead of sleeping for a fixed time. It waits up to 3 s for requests to the same site and up to 500 ms for requests to other sites. It also waits for timers that are set to 600 ms or less. While a page opens, TurboTab does not wait for other pages that the site prefetches. If the next step follows while they still load, that step waits for them, because a click may need one. When a step opens a new page, the server has up to 40 s to send it. Otherwise, a click that starts nothing returns at once. The agent can add a `wait` step for anything slower.

Batching lets an agent send many steps in one model turn, and a diff sends only the lines that changed.

## Limits

- TurboTab cannot read canvas text, CSS `::before` and `::after` content, or closed shadow roots.
- It reads at most the first 4 million characters of a PDF, and a search does not cover the rest. It cannot open a PDF that needs a password. A scanned PDF has no text to read, so the agent has to take a screenshot of it. Chrome's small headless shell shows no PDFs and treats them as downloads. Google Chrome and Chromium show them.
- A place such as `640,300` works only on a `<canvas>` or an SVG drawing that has not moved since the last screenshot, and not in a frame of another site. A drag needs both ends in the same frame and on the screen together.
- It uploads files only through a file field. It does not upload whole folders, and it does not support pages that take files only by drag and drop or with `showOpenFilePicker`.
- One browser saves at most 500 files and 5 GB. When a script starts more than 10 downloads within a second, Chrome drops the others, and TurboTab does not hear of them. An answer waits up to 30 s for a file. A longer download goes on, and a later answer reports it. The same can happen when a script of the page starts the download and the site takes a moment to send the file.
- It starts no other programs. When a link leads to a mail address, a phone number or a meeting app, TurboTab blocks it and tells the agent where it leads.
- It keeps cookies and logins only with `--profile`, and it cannot use the profile of your own Chrome.
- It has no proxy support, does not solve CAPTCHAs and does not hide that it is automated.
- It removes WebRTC, so video calls do not work.
- It cannot open a few Google hosts that Chrome uses for its own background requests, such as `safebrowsing.google.com`.
- It has no model or agent loop, so you bring your own agent.
- On arm64 Linux, TurboTab is tested only with Debian's Chromium. On x86_64 it is also tested with Google Chrome.
- Blood is pre-alpha and changes often. TurboTab builds with Blood 0.0.25.

## Work on TurboTab

```sh
blood check && blood lint && blood test
blood build -o turbotab
TURBOTAB_BROWSER="/path/to/Chrome" tests/run.sh
```

`blood test` covers the parts without a browser. `tests/run.sh` needs Node 22 or newer and drives a real Chrome through adversarial and edge-case pages.

`release/build_mac_download.sh` builds the download from the last commit. The same source gives the same checksum when you use the same Apple SDK, so you can check that a release matches this code. Version 0.5.0 was built with the macOS 27.3 SDK. `release/build_linux_download.sh` builds both Linux downloads in Docker. `release/build_npm_package.sh` packs the downloads of a published release for npm.

## License

[MIT](LICENSE)

# TurboTab benchmarks

This page covers the speed benchmarks behind the first two result tables in the [main README](../README.md#results). [webvoyager](webvoyager/README.md) has the results with a model on live websites. [online_mind2web](online_mind2web/README.md) has a setup for a second benchmark with a model, which we have not run yet.

We measured on December 25, 2026 on an Apple M5 Pro with macOS 27.3. The raw results are in [live_websites](live_websites/live_website_measurements.json) and [results](results). Every tool drove the same headless Chromium 149, and no model took part.

## Live websites

Each tool performed one short task on 17 public websites, such as sending a form, searching or following a link. Seven of them are made for practice, such as Books to Scrape. The other ten include Wikipedia, Hacker News and GitHub. [live_website_tasks.mjs](live_websites/live_website_tasks.mjs) lists them all. Every setup ran every task 5 times, with no model.

An agent looks at a page a second time when an answer came too early to hold the result or the next control. That costs another turn of its model, which takes seconds. We counted the runs that needed no second look.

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

The time is the time inside the tool until the result was in its answer, plus 50 ms before each second look. It adds up the median of each task. These are the medians in seconds. A number in brackets counts the runs out of 5 that needed a second look.

| Website | TurboTab | Stagehand, quiet network | agent-browser, quiet network | Browser Use | chrome-devtools-mcp | Playwright MCP | agent-browser | Playwright MCP, no waits | Stagehand |
|---|---|---|---|---|---|---|---|---|---|
| Books to Scrape | 0.7 | 2.1 | 2.4 | 1.4 | 1.3 | 1.4 | 0.9 | 1.0 | 0.9 |
| Can I use | 2.3 | 3.2 | 9.2 | 3.6 (5) | 1.8 (5) | 1.9 (5) | 2.9 | 1.8 (5) | 0.8 (5) |
| GitHub Trending | 0.7 | 2.8 | 3.7 | 1.3 | 1.3 | 1.7 | 0.8 | 0.8 | 0.9 |
| Go packages | 0.7 | 1.9 | 2.1 | 1.3 | 1.2 | 1.3 | 0.8 | 0.8 | 0.4 (5) |
| Hacker News search | 1.5 | 2.8 | 2.8 | 1.5 | 1.3 | 0.8 (5) | 0.9 | 0.8 (5) | 1.5 (5) |
| httpbin order form | 0.4 | 1.6 | 2.6 | 1.1 | 1.0 | 1.0 | 0.7 | 0.5 | 0.5 (2) |
| Hugging Face | 0.9 | 2.2 | 6.4 | 1.3 (5) | 1.1 (5) | 1.1 (5) | 1.1 (5) | 1.1 (5) | 1.2 (5) |
| Node.js | 0.8 | 2.1 | 2.2 | 1.5 | 0.9 | 1.0 | 0.6 | 0.5 | 0.5 (5) |
| Playwright TodoMVC | 0.2 | 1.3 | 2.2 | 0.5 | 0.8 | 0.8 | 0.4 | 0.3 | 0.3 |
| Python documentation | 0.6 | 2.2 | 2.0 | 1.1 | 1.2 | 0.8 | 0.8 (5) | 0.8 (5) | 0.8 (5) |
| Quotes to Scrape | 1.0 | 2.7 | 3.0 | 1.7 | 1.7 | 2.4 | 1.2 | 2.0 | 0.7 |
| React documentation | 1.5 | 2.3 | 6.2 | 1.3 | 0.8 | 1.0 | 0.6 (1) | 5.6 | 0.5 |
| RFC Editor | 2.7 | 2.9 | 3.0 | 2.2 | 1.8 (5) | 2.6 | 1.7 (5) | 1.7 (5) | 1.3 (5) |
| Selenium test form | 0.3 | 1.4 | 1.7 | 1.0 | 0.9 | 0.9 | 0.6 | 0.4 | 0.4 (4) |
| The Internet | 5.7 (5) | 6.4 (5) | 6.6 (5) | 6.1 (5) | 6.0 (5) | 5.9 (5) | 5.9 (5) | 5.8 (5) | 5.7 (5) |
| Toolshop | 2.1 | 3.3 | 3.4 | 2.8 | 1.9 | 2.2 (5) | 1.1 (5) | 1.7 (5) | 1.2 (5) |
| Wikipedia | 0.9 | 2.1 | 2.2 | 1.6 | 1.2 | 1.1 | 0.9 | 0.9 | 0.7 (1) |

- Nothing told a tool which text to wait for, because an agent does not know it either. Several of these tools can wait for a text, and with the right one they would need fewer second looks.
- Stagehand and agent-browser leave the waiting to your code. We measured each of them as it is, and with its own wait for a quiet network after opening a page and after each group of steps, for at most 5 s.
- If the result was still missing 8 s after the last step, our script loaded the page again, waited 1 s and repeated the steps. That happened only to Stagehand without the extra wait, in all 5 runs on Hacker News search and RFC Editor and in 2 runs on Hugging Face. The times above leave out both waits, because our script chose them. With them, Stagehand's total is 36 s. `ms` in the raw file includes them.
- With its waits turned off, Playwright MCP takes 5 s for the click on react.dev, in every run. The tool itself spends this time.
- Browser Use printed whole pages instead of its default 3,000 characters, and TurboTab ran with `--no-answer-limit`. A result that a tool cut off therefore never counted against it.
- chrome-devtools-mcp opens a narrower window by default, in which nodejs.org hides its menu. We made it 1,280 pixels wide.
- Playwright MCP ran with `--snapshot-mode none`, because we ask for the page after its last step anyway. This saves it a second snapshot.
- The Internet is a practice site on which this page waits 5 s before it shows its result, so no tool had it in its first answer.
- Three tools ran side by side, and each took the websites in its own random order. The websites and the network change, so your times will differ.
- We chose the tasks ourselves. We replaced Open Library, which showed a human check and has a search field without a name, with Node.js. TurboTab failed the Node.js task at first, because it did not read a sidebar that the page shows although its element is marked as closed. We fixed that before this run.
- TurboTab ran as a build from shortly before version 0.3.0. The final version has stricter rules for hidden text. On the same day we ran it 5 more times on every website, without the other tools. It needed a second look only on The Internet again and took 24 s. [final_version_measurements.json](live_websites/final_version_measurements.json) has these runs.

## Cold start and three tasks on a local website

| Tool | Cold start | Add to cart | Search | 7-step checkout |
|---|---|---|---|---|
| TurboTab | 522 ms | 89 ms | 361 ms | 98 ms |
| Stagehand 4.5.0 (Browserbase) | 854 ms | 90 ms | 355 ms | 103 ms |
| Playwright MCP 0.0.88, no waits | 602 ms | 112 ms | 352 ms | 137 ms |
| agent-browser 0.45.1 | 786 ms | 103 ms | 374 ms | 374 ms |
| chrome-devtools-mcp 1.17.0 | 783 ms | 252 ms | 377 ms | 627 ms |
| Browser Use 1.0.12 | 898 ms | 200 ms | 474 ms | 795 ms |
| Stagehand 4.5.0, waits for a quiet network | 1,369 ms | 613 ms | 883 ms | 629 ms |
| Playwright MCP 0.0.88 | 606 ms | 1,037 ms | 352 ms | 1,061 ms |
| agent-browser 0.45.1, waits for a quiet network | 2.1 s | 719 ms | 989 ms | 987 ms |
| Browser Use 0.13.14 | 990 ms | 779 ms | 411 ms | 2.3 s |

The times are medians of 20 runs for each task and 40 runs for the cold start, which goes from starting the tool to the text of the first page. A run ends when the text the agent sees is right. For the checkout, the order on the server must also be right.

If the first answer was wrong, the benchmark looked again without a pause for up to 5 s, and that time counts. A run would have failed if the answer was still wrong then, or if the tool gave no answer within 60 s. No run failed. Part of each time is the test site itself, which takes 80 ms for the cart and the checkout and 350 ms for the search.

- Stagehand is as fast as TurboTab on these three tasks. It returns as soon as its clicks are done, so its first answer never showed the result. agent-browser works the same way.
- Stagehand and Browser Use are libraries, so they were timed inside their own process. This saves them the messages that an MCP server exchanges with its client. Their cold start also leaves out the time that Node or Python needs to start.
- The cold start of Browser Use 1.0 varies. Its median was 707 ms on the day before and 898 ms in this run. The other medians changed by less than 5%, except for the two rows with the quiet network, which are new.
- On a real site, most of the time goes to the network and the site.

## A large page, memory and installed size

| Tool | All rows in one answer | Size | Default answer | Size | Memory without the browser | Installed size |
|---|---|---|---|---|---|---|
| TurboTab | 145 ms | 279 KB | 6.7 ms | 2.0 KB | 5.5 MB | 1.2 MB |
| Playwright MCP 0.0.88, no waits | 424 ms | 1.5 MB | 419 ms | 1.5 MB | 184 MB | 19 MB |
| Playwright MCP 0.0.88 | 430 ms | 1.5 MB | 477 ms | 1.5 MB | 183 MB | 19 MB |
| chrome-devtools-mcp 1.17.0 | 2.1 s | 815 KB | 2.2 s | 815 KB | 273 MB | 9.9 MB |
| agent-browser 0.45.1 | 2.1 s | 1.3 MB | 2.2 s | 1.3 MB | 16 MB | 23 MB |
| Stagehand 4.5.0 (Browserbase) | 2.4 s | 1.2 MB | 2.5 s | 1.2 MB | 186 MB | 26 MB |
| Browser Use 1.0.12 | 9.7 s | 244 KB | 10.0 s | 3.1 KB | 106 MB | 160 MB |
| Browser Use 0.13.14 | not possible |  | 4.1 s | 9.3 KB | 128 MB | 320 MB |

The page is a table with 5,000 rows. For "all rows", every tool sent the whole table in one answer, and the benchmark checked every row. TurboTab needs `--no-answer-limit` for that, and Browser Use 1.0 a larger `max`. Browser Use 0.13 cannot send a page of this size whole. By default, TurboTab returns the rows near the viewport, and Browser Use 1.0 prints the first 2,400 and the last 600 characters of the page.

These are medians of 5 runs. The memory is a median of 4, taken during the three tasks above and not on the page with 5,000 rows.

## What to know about the setup

- Tools that can send several steps at once did so. Every tool kept its default waits, except in the rows that say otherwise. The "no waits" row is Playwright MCP with its documented settings that turn off waiting and extra output.
- The local tests ran one tool at a time, in random order.
- TurboTab ran as a build from shortly before version 0.3.0 here too. We also timed builds from before and after these tests and the final version in turns, on the page with 5,000 rows and on the shop page. Their times differ by less than 5%.
- Version 0.5.0 has a size of 1.4 MB. We timed it in turns with version 0.4.0 on a Mac, on the same two pages. No median differs by more than 2%.
- Browser Use 0.13 ran without its extensions and screenshots, which makes it faster.
- The numbers show how long a tool takes to act and answer, and not how well an agent plans.

## Run it yourself

The benchmark needs macOS, Node 22, Python 3.11 and a display that is awake, because Chrome draws no frames on a sleeping one. It takes about 45 minutes. Run it from the root of the repository after `blood build -o turbotab`.

```sh
sh bench/install_tools.sh
export BENCH_BROWSER="/path/to/Chromium"
for part in tasks cold table rows; do node bench/run_benchmark.mjs $part; done
node bench/live_websites/measure_live_websites.mjs bench/live_websites/live_website_measurements.json
node bench/live_websites/summarize_live_websites.mjs bench/live_websites/live_website_measurements.json
cd bench && node summarize_results.mjs results/tasks.json results/cold.json results/table.json results/rows.json
```

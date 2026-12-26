# TurboTab on WebVoyager

[WebVoyager](https://github.com/MinorJerry/WebVoyager) is an academic benchmark of 643 tasks on 15 live websites. Browser Use, Magnitude, H Company, OpenAI and Microsoft have all published scores on it. We ran 108 of its tasks once with TurboTab, once with Browser Use 1.0.12 and once with Playwright MCP 0.0.88, with the same model, the same Chromium and the same judge, on December 24, 2026.

The three tools solved about the same number of tasks. On the 48 tasks that TurboTab was not tuned on, the agent needed about half the time with TurboTab, model included, mostly because it added fewer pauses. TurboTab and Browser Use themselves opened live pages about equally fast, as the test further down shows. Browser Use needed the fewest calls and sent the least text to the model.

## 48 tasks that TurboTab was not tuned on

| 48 tasks, one attempt each | TurboTab | Browser Use | Playwright MCP |
|---|---|---|---|
| Solved | 42 (88%) | 40 (83%) | 41 (85%) |
| Refused by the website | 2 | 4 | 1 |
| Not solved for another reason | 4 | 4 | 6 |

All four refusals of Browser Use came from Amazon, which showed it a bot check on every task. On the 44 other tasks Browser Use solved 40, and TurboTab and Playwright MCP solved 39 each. A difference this small says nothing about which tool is better.

| 36 tasks that all three solved | TurboTab | Browser Use | Playwright MCP |
|---|---|---|---|
| Full time, model included | 538 s | 1,118 s | 1,181 s |
| Part of it spent in the browser tool | 272 s | 776 s | 826 s |
| Pauses that the agent asked for | 83 s | 584 s | 569 s |
| Tool time without these pauses | 189 s | 192 s | 257 s |
| Tool calls | 220 | 184 | 248 |
| Text sent to the model | 567 KB | 266 KB | 387 KB |

The full time runs from the moment the agent sees the goal until it sends its answer. It leaves out opening the first page, which the other rows include, and it contains the screenshot that we took for the judge after every call. TurboTab was faster than Browser Use on 35 of the 36 tasks and faster than Playwright MCP on 31.

Neither row about pauses is a fair speed comparison. The time with pauses charges a tool for an agent that waits longer than it has to. The time without them gives a tool credit for waiting that somebody has to do. TurboTab watches the page and answers when it has settled, and that wait is part of TurboTab's 189 seconds. The `wait_for_load()` function of Browser Use only checks that the document has loaded, and a note in its code says that it misses pages that draw their content later. The agent therefore added a fixed pause to 172 of its 250 code calls, from less than a second to 20 seconds. The next section measures the wait that the pages really need.

We counted the pauses in the steps and the code that the agent sent. A pause in a loop, a branch or a helper function counts in full, so the times without pauses are the lowest estimate for Browser Use and Playwright MCP. The highest are 208 and 344 seconds. [count_agent_pauses.py](count_agent_pauses.py) does the counting. Over all 48 tasks, solved or not, the lowest estimates are 317 seconds for TurboTab, 291 for Browser Use and 812 for Playwright MCP.

Browser Use lets the model write Python that picks what it wants from the page, and Playwright MCP lets it run JavaScript. TurboTab does not run code from the model. It offers `find` to ask for the lines that matter, and still sends twice as much text as Browser Use.

## Time until the needed text is there

This test has no model. It opens 39 pages that agents had opened in the 48 tasks and stops the clock when the tool's answer contains up to three texts that an agent used in its final answer.

| 39 live pages, 3 loads each | TurboTab | Browser Use | Playwright MCP |
|---|---|---|---|
| Time until the text is there, median page | 1.1 s | 1.4 s | 1.8 s |
| Sum over the 38 pages that every tool could read | 53 s | 60 s | 103 s |
| First answer had the text | 111 of 117 | 102 of 117 | 100 of 117 |
| Text never came within 15 seconds | 3 of 117 | 0 of 117 | 0 of 117 |

TurboTab and Browser Use are close. TurboTab was faster on 23 pages and Browser Use on 16, and a gap of this size can be chance. Two arXiv search pages add a lot of noise, because their server took between 2 and 18 seconds. Without them the sums are 40, 48 and 90 seconds.

TurboTab never showed one text on the Apple home page. It stands in a gallery slide outside the visible page, which TurboTab leaves out and the other two tools read. On one BBC article TurboTab needed a second look in all three loads.

All 15 first answers of Browser Use that came too early were on Google Maps, and the text was there at most 1.5 seconds later. On the 34 other pages its first answer was always right. In the 48 tasks, 112 of the 172 Browser Use calls with a pause opened an address, and they paused for 6 seconds on average. Opening these pages needed much less. The other 60 calls paused after clicks and other steps, which this test does not measure.

The test favors Browser Use and Playwright MCP in one way. When the first answer is too early, they check the page every 0.05 seconds for exactly the right text, which an agent can only do when it already knows what to look for. The test favors TurboTab in another way, because it ran with a build from shortly before version 0.1.0, which is newer than the one in the 48 tasks.

The test only opens addresses and leaves out clicks, filters and forms. It skips Amazon, Booking.com and Google Flights because of their bot checks, and Wolfram Alpha because it draws its results as pictures.

## The first 60 tasks

These ran with an older TurboTab, before `find` worked on `open` and `act` and before TurboTab left out repeated menus. We chose those changes after reading these runs, so only the 48 tasks above are a fair test of them.

| 60 tasks, one attempt each | TurboTab, older version | Browser Use | Playwright MCP |
|---|---|---|---|
| Solved | 38 (63%) | 38 (63%) | 39 (65%) |
| Refused by the website | 14 | 16 | 14 |
| Not solved for another reason | 8 | 6 | 7 |

| 35 tasks that all three solved | TurboTab, older version | Browser Use | Playwright MCP |
|---|---|---|---|
| Time in the browser tool | 206 s | 384 s | 414 s |
| Pauses that the agent asked for | 65 s | 271 s | 154 s |
| Time without these pauses | 141 s | 114 s | 260 s |
| Tool calls | 224 | 132 | 238 |
| Text sent to the model | 765 KB | 249 KB | 360 KB |

[results.json](results.json) lists every task with its verdict and measurements. The full time is only there for the 48 tasks. We took it from the time stamps in the agent's transcripts. The recordings themselves are not in this repository, because they hold the text of the websites.

## How we ran it

We drew the first 60 tasks at random before the first run, four for each of the 15 websites. They come from the 584 tasks that both Browser Use and Magnitude keep in their versions of the benchmark. We used Magnitude's wording, which updates old dates, and moved the travel dates one year later.

We drew the other 48 tasks in the same way from the tasks that were left, before any tool had run them. They cover 12 websites. We left out Google Search, Allrecipes and Cambridge Dictionary because these had refused nearly every attempt in the first 60 tasks. This is the main reason why the scores on the 48 tasks are higher. [sampled_task_ids.json](sampled_task_ids.json) lists all tasks.

Claude Sonnet 5.6 at medium effort was the agent. It worked on up to five tasks per session, with the same instructions for every tool and a new browser for every task. It had one attempt and 40 tool calls per task. The tools took turns, so they met the websites at about the same time. The exception is Browser Use on the first 60 tasks, which ran later on the same day.

Claude Sonnet 5.6 was also the judge and followed WebVoyager's own judge instructions. It saw the task, the answer and up to 15 screenshots, in mixed order and without the name of the tool. We read the verdicts of every task on which the tools differed and changed none.

The first 30 tasks showed that TurboTab could not click buttons that are drawn as text under a transparent control, which is how Amazon builds its buttons. We fixed that before the next 30 and did not run the first 30 again, so the results include the bug.

The 48 tasks showed that TurboTab gave up on a page when its server needed more than 15 seconds, which happened four times on arXiv. We fixed that afterwards. A review of the code then found cases in which TurboTab could click the wrong one of two controls with the same name, or an invisible control on top of the one the agent meant. We fixed those too. The results of the 48 tasks come from the version before these fixes.

Version 0.2.0 sends less text per call. `open` shows half a screen below the visible part instead of a whole one, and a long result of `find` has one line around each match instead of two. We ran the 48 tasks again on December 25, 2026 with a build from shortly before that version, the same model and the same judge instructions. TurboTab solved 43 tasks. The text per call fell by 14%, from 2,677 to 2,296 bytes. The agents made 399 calls instead of 332, so the total text did not fall. The four Google Flights tasks account for 47 of the 67 extra calls, because the website kept showing errors. On the 36 tasks in the table above, the total was 557 KB instead of 567 KB. One run on live websites is too little to measure the saving, and the tables on this page keep the first run because the other two tools ran on the same day.

## What the numbers do not say

- They cannot be compared with the scores that companies publish. Those come from other models, other judges and other sets of tasks. Browser Use [reported 89.1%](https://browser-use.com/posts/sota-technical-report) in 2024 with GPT-4o and 55 tasks removed.
- The same model did the tasks and judged them. The original judge was GPT-4V.
- The judge was not always consistent. On `Huggingface--12` it accepted an answer from TurboTab that it rejected from Playwright MCP. On `Google_Flights--12` it rejected an answer from TurboTab that it accepted from the other two.
- TurboTab does not hide that it is automated, and websites that refuse automated browsers refuse it too. Browser Use also sells a cloud service that it advertises as a way past such checks. We tested only its open-source version, on the same computer as the other tools.
- Booking.com dropped the dates for every tool, and Google Flights showed errors to all three.
- With 48 or 60 tasks and one attempt, a tool's score can easily move by 10 points from one run to the next.

## Run it yourself

You need Node 22, TurboTab, an agent that can run shell commands, and the two other tools from `bench/install_tools.sh`.

```sh
export BENCH_BROWSER="/path/to/Chromium"
node bench/webvoyager/build_sampled_tasks.mjs "first half" runs/first
node bench/webvoyager/agent_browser_session.mjs turbotab runs/first/turbotab-1
```

The last command starts one session. Give an agent the text of [agent_instructions.md](agent_instructions.md) with the path of that session's `browser` command. Each session writes its calls to `calls.jsonl` and its answers, tool time and full time to `results.jsonl`. When all sessions are done, these commands count the pauses and prepare the cases for the judge.

```sh
python3 bench/webvoyager/count_agent_pauses.py runs/first
node bench/webvoyager/build_blind_judging.mjs runs/first runs/first-judging
```

This command opens the live pages of [live_page_texts.json](live_page_texts.json) with all three tools and writes every measurement, as in [live_page_timings.json](live_page_timings.json). It takes about two minutes per round.

```sh
node bench/webvoyager/time_until_text.mjs timings.json 3
```

The judge instructions are the `SYSTEM_PROMPT` in WebVoyager's [auto_eval.py](https://github.com/MinorJerry/WebVoyager/blob/main/evaluation/auto_eval.py).

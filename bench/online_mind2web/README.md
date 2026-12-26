# TurboTab on Online-Mind2Web

[Online-Mind2Web](https://github.com/OSU-NLP-Group/Online-Mind2Web) has 300 tasks on 136 live websites and is the benchmark that browser agent companies cite most in 2026. We have not run it yet, because the tasks and the official judge need accounts of your own.

[webdriverio_benchmark.patch](webdriverio_benchmark.patch) adds TurboTab to the [WebdriverIO benchmark](https://github.com/webdriverio/benchmark), which runs a fixed sample of 100 of these tasks with Playwright MCP, Stagehand, agent-browser and others. The patch also changes the judge to GPT-6 Luna, which the authors of Online-Mind2Web recommend since OpenAI shut down o4-mini. We tested that the harness starts TurboTab and takes its screenshots. We have not tested a full run.

You need Node 24, Chrome, Python 3 and three credentials.

- `HF_TOKEN` is a Hugging Face token of an account that accepted the [terms of the dataset](https://huggingface.co/datasets/osunlp/Online-Mind2Web).
- `ANTHROPIC_API_KEY` pays for the agent.
- `OPENAI_API_KEY` pays for the judge.

```sh
git clone https://github.com/webdriverio/benchmark && cd benchmark
git checkout 8c63705737c78fc5ec67d8a59ede2920b0461a49
git apply /path/to/turbotab/bench/online_mind2web/webdriverio_benchmark.patch && npm install
export TURBOTAB_LOCAL=/path/to/turbotab/turbotab
npm run bench -- --setups turbotab,playwright-mcp,stagehand
node src/judge.ts results/RUN
```

Run TurboTab and the other tools on the same day with the same judge. The results that WebdriverIO published used o4-mini, so new scores cannot be compared with them.

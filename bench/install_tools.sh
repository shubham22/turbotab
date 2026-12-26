#!/bin/sh
# Installs the measured versions of the other tools into bench/.tools. Needs Node 22, Python 3.11 or newer, and about 700 MB.
set -eu
cd "$(dirname "$0")"
npm install --prefix .tools/browserbase --no-audit --no-fund @browserbasehq/stagehand@4.5.0
npm install --prefix .tools/agent-browser --no-audit --no-fund agent-browser@0.45.1
npm install --prefix .tools/playwright-mcp --no-audit --no-fund @playwright/mcp@0.0.88
npm install --prefix .tools/chrome-devtools-mcp --no-audit --no-fund chrome-devtools-mcp@1.17.0
python3 -m venv .tools/browser-use/venv && .tools/browser-use/venv/bin/pip install --quiet browser-use==1.0.12
python3 -m venv .tools/browser-use/venv-classic && .tools/browser-use/venv-classic/bin/pip install --quiet browser-use==0.13.14

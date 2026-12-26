# TurboTab

[TurboTab](https://github.com/shubham22/turbotab) is a fast, locked-down browser for AI agents. It drives headless Chrome and gives an agent six tools over the Model Context Protocol (MCP).

You need Google Chrome or Chromium on a Mac with Apple silicon and macOS 15 or newer, or on Linux with glibc 2.34 or newer. This command checks that TurboTab finds Chrome and can start it.

```sh
npx -y turbotab doctor
```

Add this entry to the configuration of your MCP client.

```json
{ "mcpServers": { "turbotab": { "command": "npx", "args": ["-y", "turbotab", "mcp"] } } }
```

For Claude Code, run this command instead.

```sh
claude mcp add --scope user turbotab -- npx -y turbotab mcp
```

npx starts the newest version each time, unless you have installed the package yourself or name a version, as in `turbotab@0.4.0`. It keeps npm running next to TurboTab, which takes about 100 MB of memory and adds about 0.2 s to every start. The [installer on GitHub](https://github.com/shubham22/turbotab#quick-start) avoids both and does not need Node.

This package holds the same programs as the [releases on GitHub](https://github.com/shubham22/turbotab/releases) and runs no script when npm installs it. The [README on GitHub](https://github.com/shubham22/turbotab#readme) explains the tools, the options and the limits.

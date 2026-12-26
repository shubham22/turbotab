#!/bin/sh
# Installs TurboTab, a browser for AI agents, for the current user. It needs no administrator rights and does four things.
# 1. It downloads TurboTab from https://github.com/shubham22/turbotab/releases and compares the checksum.
# 2. It puts the program into ~/.local/bin.
# 3. It adds TurboTab to Claude Code for all folders, if it finds Claude Code.
# 4. It checks that Chrome starts.
# To remove TurboTab, run `claude mcp remove --scope user turbotab` and `rm ~/.local/bin/turbotab`.

# The braces make the shell read the whole script before it runs any of it, so a download that breaks off does nothing.
{
set -eu
version=0.4.0
stop() { echo "TurboTab was not installed, because $1." >&2; exit 1; }

case "$(uname -sm)" in
  Darwin*)
    # A terminal under Rosetta calls the same Mac x86_64.
    [ "$(sysctl -n hw.optional.arm64 2> /dev/null)" = 1 ] || stop "it needs a Mac with Apple silicon"
    [ "$(sw_vers -productVersion | cut -d. -f1)" -ge 15 ] || stop "it needs macOS 15 or newer"
    system=darwin-arm64 ;;
  "Linux x86_64") system=linux-x86_64 ;;
  "Linux aarch64" | "Linux arm64") system=linux-arm64 ;;
  *) stop "it runs on Macs with Apple silicon and on Linux, and this is $(uname -sm)" ;;
esac
name="turbotab-$version-$system"
program="$HOME/.local/bin/turbotab"
[ ! -d "$program" ] || stop "$program is a folder"

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cd "$work"
for file in "$name.tar.gz" "$name.tar.gz.sha256"; do
  curl -fsSLO "https://github.com/shubham22/turbotab/releases/download/v$version/$file" || stop "the download of $file failed"
done
# The `sha256sum -c` of macOS accepts an empty file of checksums, so the two are compared here.
if command -v sha256sum > /dev/null; then sum=$(sha256sum "$name.tar.gz"); else sum=$(shasum -a 256 "$name.tar.gz"); fi
[ "${sum%% *}" = "$(cut -d ' ' -f 1 "$name.tar.gz.sha256")" ] || stop "the checksum of the download is wrong"
tar -xzf "$name.tar.gz" || stop "the download could not be unpacked"

mkdir -p "$HOME/.local/bin" && cp "$name/turbotab" "$program.new" || stop "it cannot write to $HOME/.local/bin"
answer=$("$program.new" version 2>&1) || { rm -f "$program.new"; stop "it does not run on this system, which answered: ${answer:-nothing}"; }
# Moving the file into place also works while an older TurboTab is running.
mv -f "$program.new" "$program"
echo "TurboTab $version is installed as $program."

advice=
# The Claude desktop app brings its own Claude Code, which is not on the PATH. A session names that program in this variable, which is not documented.
claude=$(command -v claude || echo "${CLAUDE_CODE_EXECPATH:-}")
if [ ! -x "$claude" ]; then
  echo "Claude Code was not found, so TurboTab is not connected yet. To connect it, paste the prompt from https://github.com/shubham22/turbotab#let-claude-set-it-up into Claude Code or into the Code tab of the Claude desktop app. Another MCP client needs this entry in its configuration."
  echo "{ \"mcpServers\": { \"turbotab\": { \"command\": \"$program\", \"args\": [\"mcp\"] } } }"
elif answer=$("$claude" mcp add --scope user turbotab -- "$program" mcp 2>&1 < /dev/null); then
  echo "Claude Code can use TurboTab in every new session."
else
  case "$answer" in
    *"already exists"*) echo "Claude Code already has an entry for TurboTab, which stays as it is. If it starts another program than $program, run \"$claude\" mcp remove --scope user turbotab and then this installer again." ;;
    *) advice="TurboTab is installed, but Claude Code did not add it and answered: ${answer:-nothing}
To try again, run \"$claude\" mcp add --scope user turbotab -- \"$program\" mcp" ;;
  esac
fi

"$program" doctor < /dev/null || advice="${advice:+$advice
}TurboTab is installed, but it cannot start Chrome yet. To see why, run \"$program\" doctor. If Google Chrome is missing, get it from https://www.google.com/chrome first."
[ -z "$advice" ] || { echo "$advice" >&2; exit 1; }
}

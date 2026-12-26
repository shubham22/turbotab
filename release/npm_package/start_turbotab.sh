#!/bin/sh
# Starts the TurboTab program for this system with the arguments of the command. npm runs this script as `turbotab`.
stop() { echo "TurboTab cannot start, because $1." >&2; exit 1; }
case "$(uname -sm)" in
  Darwin*)
    # An Apple silicon Mac calls itself x86_64 when Node is a build for Intel. Apps can start this script with a PATH that lacks sysctl.
    [ "$(PATH=$PATH:/usr/sbin; sysctl -n hw.optional.arm64 2> /dev/null)" = 1 ] || stop "it needs a Mac with Apple silicon"
    [ "$(sw_vers -productVersion | cut -d. -f1)" -ge 15 ] || stop "it needs macOS 15 or newer"
    system=darwin-arm64 ;;
  "Linux x86_64") system=linux-x86_64 ;;
  "Linux aarch64" | "Linux arm64") system=linux-arm64 ;;
  *) stop "it runs on Macs with Apple silicon and on Linux, and this is $(uname -sm)" ;;
esac
[ "$system" = darwin-arm64 ] || getconf GNU_LIBC_VERSION > /dev/null 2>&1 || stop "it needs glibc 2.34 or newer, which Alpine Linux does not have"
# npm puts a link to this script on the PATH. `exec` puts TurboTab in the place of this shell, so only TurboTab stays in memory.
script=$(readlink -f "$0")
exec "${script%/*}/programs/$system/turbotab" "$@"

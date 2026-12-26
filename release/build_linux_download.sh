#!/bin/sh
# Builds the Linux downloads of TurboTab for x86_64 and arm64 and their SHA-256 checksums from the last commit, into dist/.
# It needs Docker. The computer builds the architecture that is not its own through emulation, which takes longer.
set -eu
cd "$(dirname "$0")/.."
stop() { echo "release: $1" >&2; exit 1; }
command -v docker > /dev/null || stop "Docker is not on the PATH"
[ "$(git rev-parse --is-shallow-repository)" = false ] || stop "the file dates need the whole git history, so clone without --depth"
git rev-parse -q --verify HEAD > /dev/null || stop "there is no commit to build from"
changed_at=$(git log -1 --format=%ct -- src package.blood LICENSE)
for arch in ${*:-amd64 arm64}; do
  git archive HEAD | docker buildx build --platform "linux/$arch" --build-arg "CHANGED_AT=$changed_at" -f release/linux_download.Dockerfile --output dist -
done
cat dist/turbotab-*-linux-*.sha256

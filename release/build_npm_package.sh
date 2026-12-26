#!/bin/sh
# Builds the npm package turbotab into dist/. It holds the three downloads of the published release, so publish the release first.
set -eu
# npm keeps the permissions of the files, and every user has to be able to start the programs.
umask 022
cd "$(dirname "$0")/.."
stop() { echo "release: $1" >&2; exit 1; }
command -v npm > /dev/null || stop "npm is not on the PATH"
version=$(sed -n 's/^ *version: "\(.*\)"$/\1/p' package.blood)

root=$PWD
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/package/programs" "$root/dist"
(cd release/npm_package && cp package.json README.md start_turbotab.sh ../../LICENSE "$work/package/")
cd "$work"
for system in darwin-arm64 linux-arm64 linux-x86_64; do
  name="turbotab-$version-$system"
  for file in "$name.tar.gz" "$name.tar.gz.sha256"; do
    curl -fsSLO "https://github.com/shubham22/turbotab/releases/download/v$version/$file" || stop "the release has no file $file"
  done
  sum=$(shasum -a 256 "$name.tar.gz")
  [ "$sum" = "$(cat "$name.tar.gz.sha256")" ] || stop "the checksum of $name.tar.gz is wrong"
  tar -xzf "$name.tar.gz"
  mv "$name" "package/programs/$system"
done
cd package
# The package.json of the repository has no version, so npm refuses to publish it without the programs.
npm pkg set "version=$version"
npm pack --pack-destination "$root/dist"
# Without the ./ npm would look for a GitHub repository of that name.
echo "To publish it, run npm publish ./dist/turbotab-$version.tgz"

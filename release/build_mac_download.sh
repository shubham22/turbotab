#!/bin/sh
# Builds the Mac download of TurboTab and its SHA-256 checksum from the last commit, into dist/, next to a copy of the installer.
# The same source and the same Apple SDK always give the same files, because the build starts with an empty compiler cache.
set -eu
cd "$(dirname "$0")/.."
stop() { echo "release: $1" >&2; exit 1; }
[ "$(uname -sm)" = "Darwin arm64" ] || stop "this builds the download for Apple silicon, so run it on such a Mac"
command -v blood > /dev/null || stop "Blood is not on the PATH"
[ "$(git rev-parse --is-shallow-repository)" = false ] || stop "the file dates need the whole git history, so clone without --depth"
git rev-parse -q --verify HEAD > /dev/null || stop "there is no commit to build from"
# The oldest macOS that the binary runs on, as the README says.
export MACOSX_DEPLOYMENT_TARGET=15.0

root=$PWD
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
git archive -o "$work/source.tar" HEAD
mkdir "$work/source"
tar -xf "$work/source.tar" -C "$work/source"
version=$(sed -n 's/^ *version: "\(.*\)"$/\1/p' "$work/source/package.blood")
blood_version=$(sed -n 's/^ *toolchain: "\(.*\)"$/\1/p' "$work/source/package.blood")
name="turbotab-$version-darwin-arm64"

(cd "$work/source" && blood build --release --db "$work/cache" -o turbotab)
[ "$("$work/source/turbotab" version)" = "turbotab $version" ] || stop "TurboTab and package.blood name different versions"
grep -qx "version=$version" "$work/source/release/install_turbotab.sh" || stop "install_turbotab.sh and package.blood name different versions"

# Parts of Blood's library are inside the binary, so its license and notices go along.
mkdir -p "$work/$name/licenses/blood"
cp "$work/source/turbotab" "$work/source/LICENSE" "$work/$name/"
for notice in LICENSE THIRD-PARTY-NOTICES.md UNICODE-LICENSE.txt; do
  cp "$HOME/.blood/toolchains/v$blood_version/$notice" "$work/$name/licenses/blood/"
done
chmod 755 "$work/$name/turbotab"
chmod 644 "$work/$name/LICENSE" "$work/$name/licenses/blood/"*
changed_at=$(TZ=UTC git log -1 --date=format-local:%Y%m%d%H%M.%S --format=%cd -- src package.blood LICENSE)
find "$work/$name" -type f -exec env TZ=UTC touch -t "$changed_at" {} +

cd "$work"
find "$name" -type f > files.txt
LC_ALL=C sort -o files.txt files.txt
tar -cf "$name.tar" --format ustar --no-xattrs --no-mac-metadata --uid 0 --gid 0 --uname root --gname wheel -T files.txt
gzip -9n "$name.tar"
shasum -a 256 "$name.tar.gz" > "$name.tar.gz.sha256"
mkdir -p "$root/dist"
mv "$name.tar.gz" "$name.tar.gz.sha256" "$root/dist/"
cp "$work/source/release/install_turbotab.sh" "$root/dist/"
echo "Built with the macOS $(xcrun --show-sdk-version) SDK and Blood $blood_version"
cat "$root/dist/$name.tar.gz.sha256"

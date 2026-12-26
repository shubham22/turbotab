# Builds the Linux download of TurboTab and its SHA-256 checksum. Run release/build_linux_download.sh, which gives the source and the arguments.
FROM debian:bookworm-slim@sha256:8fc23199a66929a35c183c2592c022cd5a99f07fd512fc0e1b9cee4b7329fe2c AS build
RUN apt-get update && apt-get install -y --no-install-recommends clang-16 lld-16 libc6-dev ca-certificates curl
WORKDIR /source
COPY . .
ARG TARGETARCH CHANGED_AT
RUN <<'BUILD'
set -eu
stop() { echo "release: $1" >&2; exit 1; }
version=$(sed -n 's/^ *version: "\(.*\)"$/\1/p' package.blood)
blood_version=$(sed -n 's/^ *toolchain: "\(.*\)"$/\1/p' package.blood)
case "$blood_version $TARGETARCH" in
  "0.0.22 arm64") arch=arm64 sum=2a40114ff137097ea3910351f8859762712af567d5d4387ccf92ed15071da468 ;;
  "0.0.22 amd64") arch=x86_64 sum=f2189452575967f00d754e8a9c67dc6a915f9d8e8110b65514dcf52547e20b7b ;;
  *) stop "add the checksum of Blood $blood_version for $TARGETARCH to release/linux_download.Dockerfile" ;;
esac
mkdir /blood
curl -fsSLo /blood.tar.gz "https://github.com/anomalyco/blood/releases/download/v$blood_version/blood-$blood_version-linux-$arch.tar.gz"
echo "$sum  /blood.tar.gz" | sha256sum -c -
tar -xzf /blood.tar.gz -C /blood

BLOOD_CC=clang-16 /blood/blood build --release --db /cache -o turbotab
[ "$(./turbotab version)" = "turbotab $version" ] || stop "TurboTab and package.blood name different versions"

# Parts of Blood's library are inside the binary, so its license and notices go along.
name="turbotab-$version-linux-$arch"
mkdir -p "/work/$name/licenses/blood" /dist
cp turbotab LICENSE "/work/$name/"
cp /blood/LICENSE /blood/THIRD-PARTY-NOTICES.md /blood/UNICODE-LICENSE.txt "/work/$name/licenses/blood/"
chmod 755 "/work/$name/turbotab"
chmod 644 "/work/$name/LICENSE" "/work/$name/licenses/blood/"*
cd /work
tar --format ustar --sort name --mtime "@$CHANGED_AT" --owner root:0 --group root:0 -cf "$name.tar" "$name"
gzip -9n "$name.tar"
sha256sum "$name.tar.gz" > "$name.tar.gz.sha256"
mv "$name.tar.gz" "$name.tar.gz.sha256" /dist/
BUILD

FROM scratch
COPY --from=build /dist/ /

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
  "0.0.25 arm64") arch=arm64 sum=68a0dd09f4386ee8a39c4120857e015fc94afa1830ca98341bb7a0fb294b2249 ;;
  "0.0.25 amd64") arch=x86_64 sum=0c5e90877eda2a174500dbe02f37b35b0c5e771a7e60919b3eb42cb517fd7e84 ;;
  *) stop "add the checksum of Blood $blood_version for $TARGETARCH to release/linux_download.Dockerfile" ;;
esac
mkdir /blood
curl -fsSLo /blood.tar.gz "https://github.com/anomalyco/blood/releases/download/v$blood_version/blood-$blood_version-linux-$arch.tar.gz"
echo "$sum  /blood.tar.gz" | sha256sum -c -
tar -xzf /blood.tar.gz -C /blood

# By default Blood builds for processors from about 2013 on. TurboTab is as fast when it is built for all of them.
# Blood also packs some addresses in a way that only glibc 2.36 and newer can read, and BLOOD_NO_RELR turns that off. The
# README promises glibc 2.34, so the check below makes sure of it.
BLOOD_CPU=generic BLOOD_NO_RELR=1 BLOOD_CC=clang-16 /blood/blood build --release --db /cache -o turbotab
[ "$(./turbotab version)" = "turbotab $version" ] || stop "TurboTab and package.blood name different versions"
too_new=$(readelf -V turbotab | grep -o 'GLIBC_[A-Z0-9_.]*' | sort -u | grep -vxE 'GLIBC_2\.([0-9]|[12][0-9]|3[0-4])(\.[0-9]+)?' || true)
[ -z "$too_new" ] || stop "the program does not start with glibc 2.34, because it asks for $too_new"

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

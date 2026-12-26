#!/bin/sh
# Runs every suite at once. TURBOTAB_BROWSER is the path of the Chrome to test with.
: "${TURBOTAB_BROWSER:?Set TURBOTAB_BROWSER to the path of Chrome}"
cd "$(dirname "$0")/.." || exit 1
[ -x turbotab ] || { echo "Build TurboTab first with: blood build -o turbotab" >&2; exit 1; }
# Node 22 applies the limit to whole files too, and the slow server tests need about 60 seconds.
exec node --test --test-force-exit --test-timeout=90000 tests/*.test.mjs

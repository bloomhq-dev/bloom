#!/bin/sh
# Bundles the proof and runs it from the repository's root, hidden. Needs a test build (see blood/cloud/README.md).
#   blood/where-it-runs/run.sh [PICTURES]      run.sh cloud [PICTURES]: machines at a stand-in of InstaBox, needs Docker
set -eu
cd "$(dirname "$0")/../.."
what=proof
case "${1:-}" in cloud) what=$1; shift ;; esac
node_modules/.bin/esbuild blood/where-it-runs/$what.ts --bundle --platform=node --format=esm --packages=external \
  '--alias:#shared=./src/shared' --outfile=blood/where-it-runs/.$what.mjs '--banner:js=import { createRequire } from "node:module"; const require = createRequire(import.meta.url);' --log-level=error
unset ELECTRON_RUN_AS_NODE CLAUDECODE
export ORCA_BACKGROUND_LAUNCH=1 TMPDIR=/tmp
exec node blood/where-it-runs/.$what.mjs "$@"

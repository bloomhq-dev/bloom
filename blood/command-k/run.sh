#!/bin/sh
# Bundles the proof of Command K and runs it from the repository's root, hidden. Needs a test build (see blood/cloud/README.md).
#   blood/command-k/run.sh [PICTURES]
set -eu
cd "$(dirname "$0")/../.."
node_modules/.bin/esbuild blood/command-k/proof.ts --bundle --platform=node --format=esm --packages=external \
  '--alias:#shared=./src/shared' --outfile=blood/command-k/.proof.mjs '--banner:js=import { createRequire } from "node:module"; const require = createRequire(import.meta.url);' --log-level=error
unset ELECTRON_RUN_AS_NODE CLAUDECODE
export ORCA_BACKGROUND_LAUNCH=1 TMPDIR="${TMPDIR:-/tmp}"
exec node blood/command-k/.proof.mjs "$@"

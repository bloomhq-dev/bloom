#!/bin/sh
# Bundles the proof and runs it from the repository's root, hidden. Needs Docker and a test build; see README.md.
set -eu
cd "$(dirname "$0")/../.."
node_modules/.bin/esbuild blood/cloud/proof.ts --bundle --platform=node --format=esm --packages=external \
  '--alias:#shared=./src/shared' --outfile=blood/cloud/.proof.mjs '--banner:js=import { createRequire } from "node:module"; const require = createRequire(import.meta.url);' --log-level=error
unset ELECTRON_RUN_AS_NODE CLAUDECODE
# A short path, as in a person's home: the names of SSH's own lines have to fit in it.
export ORCA_BACKGROUND_LAUNCH=1 TMPDIR=/tmp
exec node blood/cloud/.proof.mjs "$@"

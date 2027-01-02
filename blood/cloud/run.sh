#!/bin/sh
# Bundles the proof and runs it from the repository's root, hidden. Needs Docker and a test build; see README.md.
#   blood/cloud/run.sh [what proof.ts says]   run.sh off [PICTURES]: Bloom without a key   run.sh card [PICTURES]: the card for the key   run.sh page [PICTURES]: Claude's steps and InstaBox's site on one page   run.sh replace [PICTURES]: a token that is there gets replaced   run.sh places [PICTURES]: where work runs, with two providers   run.sh real: what real.sh starts
set -eu
cd "$(dirname "$0")/../.."
what=proof
case "${1:-}" in real | off | card | page | places | replace) what=$1; shift ;; esac
node_modules/.bin/esbuild blood/cloud/$what.ts --bundle --platform=node --format=esm --packages=external \
  '--alias:#shared=./src/shared' --outfile=blood/cloud/.$what.mjs '--banner:js=import { createRequire } from "node:module"; const require = createRequire(import.meta.url);' --log-level=error
unset ELECTRON_RUN_AS_NODE CLAUDECODE
# A short path, as in a person's home: the names of SSH's own lines have to fit in it.
export ORCA_BACKGROUND_LAUNCH=1 TMPDIR=/tmp
exec node blood/cloud/.$what.mjs "$@"

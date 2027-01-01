#!/bin/bash
# For the person: one real machine at InstaBox, made and deleted by a hidden Bloom of its own, in about five minutes.
#   blood/cloud/real.sh     run it in the checkout, after `dev`; it asks for the key and keeps it nowhere
# Your Bloom, its settings and its machines are not touched. The practice project is two small files.
set -euo pipefail
cd "$(dirname "$0")/../.."
[ -d node_modules/@playwright/test ] || { echo "Run dev first: the packages are missing."; exit 1; }
cat <<'TEXT'
This makes one machine at InstaBox, twice in a row (one to prepare, one to work on), and one snapshot, and
deletes them again. It costs a few cents at most and stops by itself after 15 minutes.
Make a key for it at https://dashboard.instabox.sh/api-keys that may read, write and delete machines and
images, and that ends tomorrow. What you paste does not show.
TEXT
if [ -z "${INSTABOX_API_KEY:-}" ]; then
  read -rsp 'Key: ' INSTABOX_API_KEY; echo
fi
read -rp 'Go on? (yes/no) ' answer
[ "$answer" = yes ] || { echo "Nothing was made."; exit 1; }
echo "Building a Bloom to test with (one to three minutes)"
log=$(mktemp "${TMPDIR:-/tmp}/bloom-real.XXXXXX")
built() { "$@" >> "$log" 2>&1 || { tail -20 "$log"; echo "The build stopped; nothing was made at InstaBox."; exit 1; }; }
built env VITE_EXPOSE_STORE=true node config/scripts/desktop-build/execution/run-electron-vite-build.mjs --mode e2e
built node config/scripts/cli-build/build-cli.mjs
[ -f out/orcad-template/orcad-template.json ] || built blood/mac/linux-server.sh
rm -f "$log"
export INSTABOX_API_KEY PICTURES=${PICTURES:-$HOME/Desktop/bloom-cloud-test}
echo "Pictures go to $PICTURES. The next dev builds Bloom Dev anew."
exec blood/cloud/run.sh real

#!/bin/bash
# Puts Bloom's own server for Linux into out/orcad-template, for the machines in the cloud. build.sh and dmg.sh run it.
#   blood/mac/linux-server.sh          from the root of a checkout with its packages installed; about half a minute
#   blood/mac/linux-server.sh parts    makes linux-server/ again; needs Docker, and a quarter of an hour
# A Mac cannot compile the few small programs for Linux, so those are ready-made in linux-server/.
set -euo pipefail
cd "$(dirname "$0")/../.."
slot=linux-x64-glibc
ready=blood/mac/linux-server

# What the ready-made programs were made from. Others than these would not fit the rest of the server.
sources() {
  find native/journal-file-lock native/orca-terminal-host native/provider-exec native/worktree-cow-clone \
    native/wayland-clipboard/Dockerfile native/rust-toolchain.toml config/patches/node-pty@*.patch \
    \( -name .build -o -name target \) -prune -o -type f -print |
    LC_ALL=C sort | while read -r file; do shasum -a 256 "$file"; done | shasum -a 256 | cut -d' ' -f1
}

if [ "${1:-}" = parts ]; then
  name=bloom-linux-parts-$$
  trap 'docker rm -f "$name" > /dev/null 2>&1 || true' EXIT
  docker run -d --init --name "$name" --platform linux/amd64 --cpus 3 --memory 4g -e CI=true -e HUSKY=0 -w /build \
    node:24-bookworm sleep infinity > /dev/null
  git archive HEAD | docker exec -i "$name" tar -x
  docker exec "$name" bash -ec '
    git init -q; git add -A; git -c user.name=b -c user.email=b@localhost commit -qm copy
    npm install -g --no-fund --no-audit pnpm@12.18.0
    curl -fsSLo /tmp/rustup-init https://static.rust-lang.org/rustup/archive/1.29.4/x86_64-unknown-linux-gnu/rustup-init
    curl -fsSL https://static.rust-lang.org/rustup/archive/1.29.4/x86_64-unknown-linux-gnu/rustup-init.sha256 |
      sed "s,[^ ]*$,/tmp/rustup-init," | sha256sum -c -
    chmod +x /tmp/rustup-init; /tmp/rustup-init -y --no-modify-path --profile minimal --default-toolchain none
    export PATH=/root/.cargo/bin:$PATH
    pnpm install --frozen-lockfile --ignore-scripts; pnpm run build:packages
    (cd native && rustup toolchain install && rustup target add x86_64-unknown-linux-musl)
    node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON config/scripts/orcad-distribution/prebuilds/build-orcad-prebuilds.mjs --slot='$slot
  docker exec "$name" tar -cz -C out/orcad-prebuilds . > "$ready/$slot.tar.gz"
  sources > "$ready/$slot.sources"
  ls -l "$ready"
  exit
fi

[ "$(sources)" = "$(cat "$ready/$slot.sources")" ] || {
  echo "The ready-made Linux programs are older than their source. Make them again with: blood/mac/linux-server.sh parts"
  exit 1
}
rm -rf out/orcad-prebuilds out/orcad-template
mkdir -p out/orcad-prebuilds
tar -xzf "$ready/$slot.tar.gz" -C out/orcad-prebuilds
# The server can also show Bloom on a phone, and is not complete without that page.
if [ ! -f out/mobile-web/manifest.json ]; then
  (cd mobile && pnpm install --frozen-lockfile)
  pnpm run build:mobile-web
fi
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON config/scripts/orcad-distribution/template/build-orcad-template.mjs --targets $slot

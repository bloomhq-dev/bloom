#!/bin/bash
# Makes the DMG of Bloom to share: one app with everything in it, for any Mac with an Apple chip. No sudo.
#   blood/mac/dmg.sh           from the last commit, into ~/Applications/BloomDMG
#   blood/mac/dmg.sh --sign    the same, signed and notarized; see README.md for what that needs
# It builds in a copy at /Users/Shared/bloom-build, so that no name or folder of the maker gets into the app.
# Bloom, Bloom Dev and an installed Orca are not touched. BLOOM_BUILD_KEEP=1 keeps the copy for a quicker next time.
# BLOOM_VERSION=2027.1.2 gives it that version instead of today's date.
set -euo pipefail

node_version=24.24.0
node_sha=a729e07b7a04780eaf657544ab0a6d6c25a64a06f835cbc4caf50d9fe4126e14
pnpm_version=12.18.0
rustup_version=1.29.4
rustup_sha=217d1f3386b158fa54c14e234bf59b060abfb955d511e2603e94ace0467796f8
# The public commit of Orca that Bloom came from; update it with every merge of a newer Orca.
orca_commit=5295be1d143c49f3fa2756b27820b05b69a9fdff

here=$(cd "$(dirname "$0")" && pwd -P)
code=$(cd "$here/../.." && pwd -P)
# In a terminal of Bloom, HOME is Bloom's own home folder; the DMG goes to the person's.
real=$(eval echo "~$(id -un)")
into=${BLOOM_DMG_INTO:-$real/Applications/BloomDMG}
work=${BLOOM_BUILD_DIR:-/Users/Shared/bloom-build}
log=$work/build.log
step= signed=
case ${1:-} in '') ;; --sign) signed=1 ;; *) echo "Not known here: $1" >&2; exit 1 ;; esac

say() { printf '\n== %s\n' "$*"; }
stop() { step=; printf '\nStopped: %s\n' "$*" >&2; exit 1; }
explain() {
  [ -n "$step" ] || return 0
  printf '\nStopped while %s. The end of %s says why:\n\n' "$step" "$log" >&2
  tail -n 40 "$log" >&2 || true
}
trap explain EXIT
quiet() { "$@" >> "$log" 2>&1; }
drop_keychain() {
  [ ! -f "$work/sign.keychain-db" ] || quiet env HOME="$work/home" security delete-keychain "$work/sign.keychain-db" || true
}

say "1/7 Checking this Mac"
[ "$(uname -sm)" = "Darwin arm64" ] || stop "this is for a Mac with an Apple chip."
[ "$(id -u)" != 0 ] || stop "run it as yourself, not with sudo."
xcodebuild -version > /dev/null 2>&1 || stop "Xcode is missing; its command line tools alone are not enough."
[ -z "$(git -C "$code" status --porcelain)" ] || stop "there are changes that are not committed; the DMG is made from a commit."
commit=$(git -C "$code" rev-parse HEAD)
# The version is the date. A second one for the same day takes the next free day, so it always sorts after the last.
published=$(cat "$here/dmg/published.txt")
[[ $published =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || stop "blood/mac/dmg/published.txt has to hold the last version that went out, like 2026.12.31."
version=${BLOOM_VERSION:-$(date +%Y.%-m.%-d)}
[[ $version =~ ^[0-9]{4}\.[0-9]{1,2}\.[0-9]{1,2}$ ]] || stop "a version is a date, like 2027.1.2; this is $version."
if [ -z "${BLOOM_VERSION:-}" ] && [ "$(printf '%s\n' "$version" "$published" | sort -V | tail -n 1)" = "$published" ]; then
  version=$(date -j -v+1d -f %Y.%m.%d "$published" +%Y.%-m.%-d)
fi
case "$work/" in *" "* | "$real"/*) stop "the build folder may not have a space in it, nor be in your home folder: $work" ;; esac
[ ! -e "$work" ] || [ -f "$work/.made-by-bloom-dmg" ] || stop "$work was not made by this script; move it away."
if [ -n "$signed" ]; then
  for name in APPLE_ID APPLE_APP_SPECIFIC_PASSWORD APPLE_TEAM_ID CSC_LINK CSC_KEY_PASSWORD; do
    [ -n "${!name:-}" ] || stop "--sign needs $name; see blood/mac/README.md."
  done
  [ -f "$CSC_LINK" ] || stop "CSC_LINK has to be the full path of the .p12 file."
fi
mkdir -p "$work" "$into"
chmod 700 "$work"
touch "$work/.made-by-bloom-dmg"
mkdir "$work/.busy" 2> /dev/null || stop "another build is running. If not, remove $work/.busy"
trap 'code=$?; explain; drop_keychain; rmdir "$work/.busy" 2> /dev/null || true; exit $code' EXIT
free=$(df -g "$work" | awk 'NR == 2 { print $4 }')
[ "$free" -ge 25 ] || stop "it needs 25 GB of free space for the build; there are $free GB."
: > "$log"
echo "   Bloom $version from $(git -C "$code" rev-parse --short HEAD)"

# Nothing of the caller's settings comes along, so no key or name can end up in the app.
keep=(HOME="$work/home" USER=bloom LOGNAME=bloom LANG=en_US.UTF-8 TMPDIR="$work/tmp" CI=true HUSKY=0
  CARGO_HOME="$work/cargo" RUSTUP_HOME="$work/rustup" DO_NOT_TRACK=1 ORCA_TELEMETRY_DISABLED=1
  ORCA_BACKGROUND_LAUNCH=1 NODE_OPTIONS=--max-old-space-size=6144 CSC_IDENTITY_AUTO_DISCOVERY=false
  BLOOM_WITHOUT=feedback,orca-account BLOOM_FOR_OTHERS=1 BLOOM_SERVER_TARGETS=linux-x64-glibc
  ORCA_MACOS_APP_NAME=Bloom ORCA_MACOS_BUNDLE_ID=blood.bloom.app ORCA_COMPUTER_MACOS_BUNDLE_ID=blood.bloom.app.computer-use
  ORCA_SOURCE_COMMIT=$orca_commit ORCA_BUILD_COMMIT=${commit:0:12} BLOOM_DMG_OUT="$work/dist" BLOOM_VERSION="$version"
  PATH="$work/tools/node/bin:$work/tools/pnpm/node_modules/.bin:$work/cargo/bin:/usr/bin:/bin:/usr/sbin:/sbin")
secret=()
if [ -n "$signed" ]; then
  keep+=(ORCA_MAC_RELEASE=1 BLOOM_MAC_TEAM_ID="$APPLE_TEAM_ID")
  secret=(APPLE_ID="$APPLE_ID" APPLE_APP_SPECIFIC_PASSWORD="$APPLE_APP_SPECIFIC_PASSWORD" APPLE_TEAM_ID="$APPLE_TEAM_ID"
    CSC_KEYCHAIN="$work/sign.keychain-db" CSC_IDENTITY_AUTO_DISCOVERY=true)
fi
run() { quiet env -i "${keep[@]}" "$@"; }
# Only what signs gets the passwords, and they stay out of the log, also when a program prints its own command.
run_signing() {
  env -i "${keep[@]}" ${secret[@]+"${secret[@]}"} "$@" 2>&1 | HIDE="${APPLE_ID:-}
${APPLE_APP_SPECIFIC_PASSWORD:-}
${CSC_KEY_PASSWORD:-}" perl -pe 'BEGIN { $| = 1; @hide = grep { length } split /\n/, $ENV{HIDE} } for my $one (@hide) { s/\Q$one\E/(left out)/g }' >> "$log"
}
# electron-builder's own keychain fails on macOS 27: it opens it with the password of the certificate.
# The home folder of the build has a keychain list of its own, so the person's list stays as it is.
make_keychain() {
  local key pass
  pass=$(openssl rand -hex 24) key=$work/sign.keychain-db
  drop_keychain
  mkdir -p "$work/home/Library/Preferences"
  run security create-keychain -p "$pass" "$key"
  run security unlock-keychain -p "$pass" "$key"
  run security set-keychain-settings "$key"
  run security import "$CSC_LINK" -k "$key" -P "$CSC_KEY_PASSWORD" -T /usr/bin/codesign
  run security set-key-partition-list -S apple-tool:,apple: -s -k "$pass" "$key"
  run security list-keychains -d user -s "$key"
}
fetch() { # url sha256 file
  [ -f "$3" ] || { curl -fsSL -o "$3.part" "$1" && mv "$3.part" "$3"; }
  echo "$2  $3" | shasum -a 256 -c - > /dev/null 2>&1 || { rm -f "$3"; stop "wrong checksum for $1; nothing of it was used."; }
}

say "2/7 Fetching Node, pnpm and Rust into $work"
step="fetching the tools"
mkdir -p "$work"/{home,tmp,tools}
fetch "https://nodejs.org/dist/v$node_version/node-v$node_version-darwin-arm64.tar.gz" "$node_sha" "$work/tools/node-$node_version.tar.gz"
if [ ! -x "$work/tools/node/bin/node" ] || [ "$("$work/tools/node/bin/node" -v)" != "v$node_version" ]; then
  rm -rf "$work/tools/node" && mkdir "$work/tools/node"
  tar -xzf "$work/tools/node-$node_version.tar.gz" -C "$work/tools/node" --strip-components 1
fi
run npm install --prefix "$work/tools/pnpm" --no-fund --no-audit "pnpm@$pnpm_version"
fetch "https://static.rust-lang.org/rustup/archive/$rustup_version/aarch64-apple-darwin/rustup-init" "$rustup_sha" "$work/tools/rustup-init"
chmod +x "$work/tools/rustup-init"
[ -x "$work/cargo/bin/rustup" ] || run "$work/tools/rustup-init" -y --no-modify-path --profile minimal --default-toolchain none

say "3/7 Installing the packages, from the commit alone"
step="installing the packages"
if [ -d "$work/code/.git" ]; then
  quiet git -C "$work/code" fetch -q --depth 1 "file://$code" "$commit"
  quiet git -C "$work/code" checkout -q --force "$commit"
  # What was built before stays out of the app; the packages may stay.
  quiet git -C "$work/code" clean -fdxq -e node_modules -e native/orca-sidecar/target -e native/orca-terminal-host/target
else
  quiet git init -q "$work/code"
  quiet git -C "$work/code" fetch -q --depth 1 "file://$code" "$commit"
  quiet git -C "$work/code" checkout -q "$commit"
fi
cd "$work/code"
# macOS shows the helpers' reasons when it asks for a permission.
sed -i '' -e 's/Orca allows/Bloom allows/' -e 's/"Application requests/"Bloom requests/' \
  config/electron-builder.config.cjs config/scripts/desktop-distribution/macos/macos-folder-usage-descriptions.cjs
# Orca's services stay off, so their addresses do not get into the app at all.
run node blood/mac/dmg/services-off.mjs
run pnpm install --frozen-lockfile
run env -C mobile pnpm install --frozen-lockfile

say "4/7 Building the app and its helpers (the longest step)"
step="building the app"
# Orca's build:release, step by step: its build:cli would also put a link in /usr/local/bin.
run pnpm run build:wsl-guest
run pnpm run build:native
run node config/scripts/cli-build/build-cli.mjs
run node config/scripts/cli-build/verify-cli-bin.mjs --fix-executable --fix-package-json
run pnpm run build:electron-vite
run pnpm run verify:built-skills-cli
run pnpm run build:web-from-renderer:manifest
run pnpm run build:mobile-web
run blood/mac/linux-server.sh
run node config/scripts/static-analysis/bloom-name/check-bloom-name.mjs --built
run node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON config/scripts/orcad-distribution/prebuilds/pinned-node-downloads.mjs darwin-arm64
run node config/scripts/native-build/node-addons/ensure-native-runtime.mjs --runtime=electron
# A signed Bloom starts this program for its terminals, by exactly this name.
! grep -rqF 'Bloom Agents' out/main || stop "the name of Orca Agents was changed in the code; see src/shared/bloom/orca-stays.ts."
ls out/renderer/assets/sidebar-*.wasm > /dev/null 2>&1 || stop "the Blood sidebar is not in the build; see $log."

say "5/7 Packing it as Bloom.app and Bloom-$version-arm64.dmg"
step="packing the app"
rm -rf "$work/dist"
# Before this the crates are not there yet; the notices name them.
run env -C native cargo fetch --locked --manifest-path orca-sidecar/Cargo.toml
run env -C native cargo fetch --locked --manifest-path orca-terminal-host/Cargo.toml
run node blood/mac/dmg/notices.mjs "$work/cargo" "$work/tools/node"
[ -z "$signed" ] || make_keychain
run_signing pnpm exec electron-builder --config blood/mac/dmg/electron-builder.cjs --mac dmg --arm64 --publish never
app=$work/dist/mac-arm64/Bloom.app dmg=$work/dist/Bloom-$version-arm64.dmg
[ -d "$app" ] && [ -f "$dmg" ] || stop "there is no app or DMG; see $log."
if [ -n "$signed" ]; then
  step="having Apple check the DMG"
  run_signing node blood/mac/dmg/notarize-dmg.mjs "$dmg"
  drop_keychain
fi

say "6/7 Checking the app, and that nothing of you is in the DMG"
step="checking the app"
quiet codesign --verify --deep --strict "$app"
run node blood/mac/dmg/check-services.mjs "$app" "$work/code"
if [ -n "$signed" ]; then
  quiet xcrun stapler validate "$app"
  quiet spctl --assess --type execute --verbose "$app"
  quiet xcrun stapler validate "$dmg"
  quiet spctl --assess --type open --context context:primary-signature --verbose "$dmg"
fi
# As the person who makes it, so that it knows whose names to look for.
quiet hdiutil verify "$dmg"
env -i HOME="$real" PATH=/usr/bin:/bin BLOOM_ALSO_PRIVATE="${BLOOM_ALSO_PRIVATE:-}" BLOOM_MAC_OF_NOBODY="${BLOOM_MAC_OF_NOBODY:-}" "$work/tools/node/bin/node" "$here/dmg/check-private.mjs" "$dmg" "$work/code" 2>&1 | tee "$into/private-check.txt" | tee -a "$log"

say "7/7 Putting it in $into"
step="copying the DMG"
cp -f "$dmg" "$into/"
(cd "$into" && shasum -a 256 "$(basename "$dmg")" > "$(basename "$dmg").sha256")
[ -n "${BLOOM_BUILD_KEEP:-}" ] || { cd / && chmod -R u+w "$work" && rm -rf "$work"; }
step=
printf '\nReady: %s\n' "$into/$(basename "$dmg")"
cat "$into/$(basename "$dmg").sha256"

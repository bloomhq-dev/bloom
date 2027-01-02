#!/bin/bash
# Makes the app itself around a built checkout. build.sh uses the functions; promote makes Bloom.app apart first:
#   blood/mac/make-app.sh FOLDER [--test FOLDER]      the app into the first folder, for the place in the other arguments
# Both need what place.sh sets, and `tar`: the name of the Node folder in $root/tools.

#   make_app APP CODE
make_app() {
  local app=$1 code=$2 pair plist=$1/Contents/Info.plist version
  # The version people see is the date on which the app is made; main.cjs keeps Orca's own for everything that compares it.
  version=$(date +%Y.%-m.%-d)
  rm -rf "$app"
  ditto "$code/node_modules/electron/dist/Electron.app" "$app"
  for pair in "CFBundleIdentifier=$id" "CFBundleName=$name" "CFBundleDisplayName=$name" CFBundleExecutable=orca-blood CFBundleIconName=bloom "CFBundleShortVersionString=$version" "CFBundleVersion=$version"; do
    plutil -replace "${pair%%=*}" -string "${pair#*=}" "$plist"
  done
  plutil -replace CFBundleURLTypes -json "[{\"CFBundleURLName\":\"$name\",\"CFBundleURLSchemes\":[\"$scheme\"]}]" "$plist"
  plutil -replace CFBundleIdentifier -string "$id.helper" "$app/Contents/Frameworks/Electron Helper.app/Contents/Info.plist"
  # "NAME Helper" with the icon in Activity Monitor, not "Electron Helper" with an empty one.
  quiet "$root/tools/$tar/bin/node" "$here/helpers.cjs" "$app" "$name" "$here/$icon"
  # macOS 26 and newer draw the icon from the catalog, older ones from the .icns; the two pictures are for an open app.
  cp "$here/$icon" "$app/Contents/Resources/electron.icns"
  cp "$here/${icon%.icns}.car" "$app/Contents/Resources/Assets.car"
  for pair in light dark; do cp "$here/${icon%.icns}-$pair.png" "$app/Contents/Resources/icon-$pair.png"; done
  ditto "$here/app" "$app/Contents/Resources/app"
  plutil -replace productName -string "$name" "$app/Contents/Resources/app/package.json"
  plutil -replace version -string "$version" "$app/Contents/Resources/app/package.json"
  quiet clang -O2 -Wall -Wextra "-DAPP_ID=\"$id\"" "-DAPP_NAME=\"$name\"" "-DPHONE_PORT=\"$port\"" ${test:+-DTEST_COPY} "$here/start.c" -o "$app/Contents/MacOS/orca-blood"
  quiet "$root/tools/$tar/bin/node" --input-type=module -e "
    import { buildDevSwiftCliHelpers } from '$code/config/scripts/native-build/macos/swift-cli-helper-macos.mjs'
    buildDevSwiftCliHelpers(process.argv[1])" "$app/Contents/MacOS" || echo "   (left out: Orca's small keyboard helpers; the app works without them)"
}

#   sign_app APP
sign_app() {
  local app=$1 program
  quiet xattr -cr "$app"
  for program in "$app/Contents/MacOS"/*; do
    [ "$(basename "$program")" = orca-blood ] || quiet codesign --force --identifier "$id" --sign - "$program"
  done
  quiet codesign --force --deep --sign - "$app"
  quiet codesign --verify --deep --strict "$app"
  # macOS keeps the icon it knew until the app's folder has another date, and ditto gave it Electron's.
  touch "$app"
}

[ "${BASH_SOURCE[0]}" = "$0" ] || return 0
set -euo pipefail
into=$1
shift
here=$(cd "$(dirname "$0")" && pwd -P)
. "$here/place.sh"
place "$@"
[ -n "$test" ] || [ ! "$into" -ef "$root" ] || { echo "Make it in another folder; promote puts it in place." >&2; exit 1; }
quiet() { "$@"; }
tar=$(basename "$(ls -d "$root"/tools/node-v*/ | sort -V | tail -n 1)")
export HOME=$root/build-home
make_app "$into/$name.app" "$(cd "$here/../.." && pwd -P)"
sign_app "$into/$name.app"

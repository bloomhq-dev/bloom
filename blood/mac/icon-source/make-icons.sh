#!/bin/bash
# Makes every icon of Bloom, Bloom Dev and the test copies from the owner's brand kit, of which this folder holds:
#   background-*.svg, flower-*.svg      03-Apple/Icon-Composer-Layers
#   flower-mono.svg                     01-Vector-Masters/Bloom-light-mono.svg
# It needs Xcode 26 or newer; the results are in git, so a build does not run it.
#   blood/mac/icon-source/make-icons.sh [FOLDER]      FOLDER also keeps the .icon files, to open in Icon Composer
# The kit draws the flower 64% as wide as the tile, small beside other apps in the Dock; here it is 84%.
# For each app in blood/mac, with -dev and -test for the other two:
#   icon.car        the icon as macOS 26 and newer draw it themselves: light, dark, clear and tinted
#   icon.icns       the light icon in fixed sizes, for older systems and disk images
#   icon-light.png, icon-dark.png   the icon that an open app hands to the Dock itself
# And in resources/bloom what the app shows inside: both icons, both tiles, the flower in one colour and for the menu bar.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd -P)
mac=$(dirname "$here")
app=$(cd "$mac/../.." && pwd -P)/resources/bloom
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
keep=${1:-$work/icons}
mkdir -p "$keep" "$app"
ictool="$(xcode-select -p)/../Applications/Icon Composer.app/Contents/Executables/ictool"
[ -x "$ictool" ] || { echo "Icon Composer is missing; it comes with Xcode 26 or newer." >&2; exit 1; }
xcrun swiftc -O "$here/art.swift" -o "$work/art"

# An image that is another one in dark mode.
both() { printf '"image-name-specializations":[{"value":"%s-light.%s"},{"appearance":"dark","value":"%s-dark.%s"}]' "$1" "$2" "$1" "$2"; }
#   layer NAME ENDING [MORE]      flat, as delivered: no glass, shine or shadow of the system on the drawing
layer() {
  printf '{"layers":[{"glass":false,"name":"%s",%s%s}],"shadow":{"kind":"none","opacity":0.5},"specular":false,"translucency":{"enabled":false,"value":0.5}}' "$1" "$(both "$1" "$2")" "${3:-}"
}
#   icon FILE.icon SCALE UP LABEL|-      the flower in that scale and so much higher; the label's text, or - for none
icon() {
  local assets=$1/Assets groups mode
  rm -rf "$1"
  mkdir -p "$assets"
  for mode in light dark; do
    # Without the shadow that the kit defines and does not use; macOS cannot read it.
    for part in flower background; do sed -E 's#<filter .*</filter>##' "$here/$part-$mode.svg" > "$assets/$part-$mode.svg"; done
    [ "$4" = - ] || "$work/art" label "$4" "$mode" "$assets/label-$mode.png"
  done
  # Tinted icons get their ground from macOS. The fill lies under the ground, for when that is hidden.
  groups=$(layer flower svg ",\"position\":{\"scale\":$2,\"translation-in-points\":[0,-$3]}"),$(layer background svg ',"hidden-specializations":[{"value":false},{"appearance":"tinted","value":true}]')
  [ "$4" = - ] || groups=$(layer label png),$groups
  printf '{"fill-specializations":[{"value":{"solid":"srgb:1.00000,1.00000,1.00000,1.00000"}},{"appearance":"dark","value":{"solid":"srgb:0.12549,0.17255,0.23922,1.00000"}}],"groups":[%s],"supported-platforms":{"squares":["macOS"]}}' \
    "$groups" | plutil -convert json -r -o "$1/icon.json" -
}
#   tile FILE.icon light|dark OUT.png      the icon as macOS draws it, without room around it
tile() {
  local rendition=Default
  [ "$2" = light ] || rendition=Dark
  "$ictool" "$1" --export-image --output-file "$3" --platform macOS --rendition "$rendition" --width 824 --height 824 --scale 1 > /dev/null
}

large=1.303
# The wide petals below are the heaviest part: a little higher, it looks centred.
raise=12
# With a label the flower is a little smaller and higher, so they do not touch.
for each in "bloom - - $large $raise" "bloom-dev DEV -dev 1.18 38" "bloom-test TEST -test 1.18 38"; do
  read -r name text ending scale up <<< "$each"
  [ "$ending" != - ] || ending=
  icon "$keep/$name.icon" "$scale" "$up" "$text"
  mkdir -p "$work/$name.car" "$work/$name.iconset"
  # Every app has its own catalog, so the icon in it has one name, "bloom".
  mkdir -p "$work/$name" && cp -R "$keep/$name.icon" "$work/$name/bloom.icon"
  xcrun actool --compile "$work/$name.car" --platform macosx --minimum-deployment-target 14.0 --app-icon bloom \
    --output-partial-info-plist "$work/$name.plist" "$work/$name/bloom.icon" > /dev/null
  cp "$work/$name.car/Assets.car" "$mac/icon$ending.car"

  for mode in light dark; do
    tile "$keep/$name.icon" "$mode" "$work/$name-$mode.png"
    "$work/art" canvas "$work/$name-$mode.png" 1024 100 "$work/$name-$mode-1024.png"
    "$work/art" shrink "$work/$name-$mode-1024.png" 512 "$mac/icon$ending-$mode.png"
  done

  # In lists the tile takes the room of the shadow, and the label is only its shape, under a large flower.
  icon "$work/$name-small.icon" "$large" $raise "$([ "$text" = - ] && echo - || echo ' ')"
  tile "$work/$name-small.icon" light "$work/$name-small.png"
  for size in "16 16x16 1" "32 16x16@2x 2" "32 32x32 2" "64 32x32@2x 5"; do
    read -r side file inset <<< "$size"
    "$work/art" canvas "$work/$name-small.png" "$side" "$inset" "$work/$name.iconset/icon_$file.png"
  done
  for size in "128 128x128" "256 128x128@2x" "256 256x256" "512 256x256@2x" "512 512x512" "1024 512x512@2x"; do
    read -r side file <<< "$size"
    "$work/art" shrink "$work/$name-light-1024.png" "$side" "$work/$name.iconset/icon_$file.png"
  done
  iconutil -c icns "$work/$name.iconset" -o "$mac/icon$ending.icns"
done

for mode in light dark; do
  "$work/art" shrink "$work/bloom-$mode-1024.png" 512 "$app/icon-$mode.png"
  "$work/art" shrink "$work/bloom-$mode.png" 256 "$app/tile-$mode.png"
done
# Orca's own set-up reads these, for the DMG's helper apps, Windows and Linux. icon.ico then comes from
# config/scripts/desktop-distribution/windows/trim-windows-icon-source.mjs.
cp "$mac/icon.icns" "$app/../build/icon.icns"
cp "$mac/icon.car" "$app/../build/Assets.car"
cp "$work/bloom-light-1024.png" "$app/../build/icon.png"
"$work/art" shrink "$work/bloom-light-1024.png" 256 "$app/../icon.png"
"$work/art" mono "$here/flower-mono.svg" "$app/menu-barTemplate.png" "$app/menu-barTemplate@2x.png" "$app/flower.svg"

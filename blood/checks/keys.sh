#!/bin/bash
# Looks for keys in the commits of a change, without those of Orca, which are public already.
# BEFORE is the commit before the change; VERSION and SHA256 are those of gitleaks.
set -euo pipefail
folder=$(mktemp -d)
file=gitleaks_${VERSION}_linux_x64.tar.gz
curl -fsSL -o "$folder/$file" "https://github.com/gitleaks/gitleaks/releases/download/v$VERSION/$file"
echo "$SHA256  $folder/$file" | sha256sum -c -
tar -xzf "$folder/$file" -C "$folder" gitleaks

there() { git cat-file -e "$1^{commit}" 2> /dev/null; }
orca=$(sed -n "s/^ORCA = '\([0-9a-f]*\)'.*/\1/p" blood/mac/bloom.py)
skip=()
if there "$BEFORE"; then skip+=("^$BEFORE"); else skip+=(--max-count=200); echo "::notice::The commit before this change is not near, so the last 200 commits are searched."; fi
if [ -n "$orca" ] && there "$orca"; then skip+=("^$orca"); fi
echo "Searching $(git rev-list --count --no-merges HEAD "${skip[@]}") commits"
"$folder/gitleaks" git --redact --no-banner --verbose --log-opts="--no-merges HEAD ${skip[*]}" .

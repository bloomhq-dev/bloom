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
range=(--no-merges HEAD "${skip[@]}")
commits=$(git rev-list --count "${range[@]}")
if [ "$commits" = 0 ]; then echo 'No commits to search.'; exit; fi

# gitleaks also says "no leaks" when git could not give it the files. So git reads all of it first, and may fail here.
if [ -n "${GH_TOKEN:-}" ]; then
  GIT_CONFIG_VALUE_0="AUTHORIZATION: basic $(printf 'x-access-token:%s' "$GH_TOKEN" | base64 -w0)"
  export GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=http.https://github.com/.extraheader GIT_CONFIG_VALUE_0
fi
git log -p "${range[@]}" > "$folder/change"

echo "Searching $commits commits"
# Without colours, for the line that says how much was searched. The keys themselves are not shown.
"$folder/gitleaks" git --redact --no-banner --no-color --verbose --log-opts="${range[*]}" . 2>&1 | tee "$folder/said"
# A change of pictures only has no text to search; otherwise nothing searched is a fault.
if grep -q ' ERR ' "$folder/said" || { grep -q ' 0 commits scanned' "$folder/said" && grep -q '^+[^+]' "$folder/change"; }; then echo '::error::The search did not work, so it says nothing.'; exit 1; fi

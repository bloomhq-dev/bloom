#!/usr/bin/env bash
set -euo pipefail

repo=bloomhq-dev/bloom
if [[ ${PREVIEW:-false} == true ]]; then
  echo 'target=main' >> "$GITHUB_OUTPUT"
  exit 0
fi
tag=$(gh api 'repos/stablyai/orca/releases?per_page=100' --jq '
  [.[] | select(.draft == false and .prerelease == false) | .tag_name |
    select(test("^v[0-9]+[.][0-9]+[.][0-9]+$"))] | .[]' | sort -V | tail -1)
[[ $tag =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]]
pin=$(gh api "repos/$repo/contents/package.json?ref=$GITHUB_SHA" --jq '.content | @base64d | fromjson | .version')
[[ $pin =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]
if [[ $(printf '%s\n' "v$pin" "$tag" | sort -Vu | tail -1) == "v$pin" ]]; then
  echo "Bloom holds v$pin. Latest Orca release is $tag."
  exit 0
fi
requests=$(gh api --paginate "repos/$repo/pulls?state=all&base=main&per_page=100" \
  --jq '.[] | select(.head.repo.full_name=="bloomhq-dev/bloom") | [.head.ref,.state,.html_url] | @tsv')
pending=$(awk -v ref="sync/orca-$tag" '$1==ref || ($1 ~ /^sync\/orca-v[0-9]+\.[0-9]+\.[0-9]+$/ && $2=="open") {print $3}' <<< "$requests")
if [[ -n $pending ]]; then
  echo "Existing review: $pending"
  exit 0
fi
echo "target=$tag" >> "$GITHUB_OUTPUT"

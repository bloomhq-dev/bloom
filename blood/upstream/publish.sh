#!/usr/bin/env bash
set -euo pipefail
repo=bloomhq-dev/bloom
[[ $TARGET =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]]
ref="sync/orca-$TARGET"
[[ $(git rev-parse "$ref^1") == "$GITHUB_SHA" ]]
[[ $(git rev-parse "$ref^2") == "$(git rev-parse "$TARGET^{commit}")" ]]
[[ $(git ls-remote origin refs/heads/main | cut -f1) == "$GITHUB_SHA" ]]
[[ $(gh api "repos/stablyai/orca/releases/tags/$TARGET" --jq '[.prerelease,.draft] | any') == false ]]
existing=$(gh api "repos/$repo/pulls?state=all&head=bloomhq-dev:$ref&base=main" --jq '.[0].html_url // empty')
if [[ -n $existing ]]; then
  echo "Existing review: $existing"
  exit 0
fi
if [[ -n $(git ls-remote origin "refs/heads/$ref") ]]; then
  git fetch --no-tags origin "refs/heads/$ref"
  [[ $(git rev-parse 'FETCH_HEAD^{tree}') == "$(git rev-parse "$ref^{tree}")" ]]
  [[ $(git show -s --format=%P FETCH_HEAD) == "$(git show -s --format=%P "$ref")" ]]
else
  git -c credential.helper= -c 'credential.helper=!gh auth git-credential' push origin "$ref:refs/heads/$ref"
fi
echo "[Review $TARGET](https://github.com/$repo/compare/main...$ref?expand=1)" >> "$GITHUB_STEP_SUMMARY"
if [[ -z ${PR_TOKEN:-} ]]; then
  for workflow in bloom-check.yml bloom-safety.yml; do
    existing_run=$(gh run list --repo "$repo" --workflow "$workflow" --branch "$ref" --event workflow_dispatch --limit 1 --json databaseId --jq '.[0].databaseId // empty')
    if [[ -z $existing_run ]]; then
      gh workflow run "$workflow" --repo "$repo" --ref "$ref"
    fi
  done
fi
GH_TOKEN="${PR_TOKEN:-$GH_TOKEN}" gh pr create --repo "$repo" --base main --head "$ref" --title "Review Orca $TARGET for Bloom" \
  --body "Merge [Orca $TARGET](https://github.com/stablyai/orca/releases/tag/$TARGET) into Bloom. [Path inventory and held changes](https://github.com/$repo/actions/runs/$GITHUB_RUN_ID).

$(head -9 "$RUNNER_TEMP/review/report.md" | tail -7)

Review verification.md and checks.patch in the artifact. Explain which upstream checks Bloom needs, any changed or removed tests and what behavior was verified outside CI.

Wait for Check and Safety. Verify the updater remains off, bot access and worker handoffs still honor Bloom rules, and the app still identifies as Bloom. Keep both parents with a merge commit." | tee -a "$GITHUB_STEP_SUMMARY"

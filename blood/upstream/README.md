# Reviewing Orca changes in Bloom

Bloom's repository can be independent on GitHub. Git records the original Orca commits. Each candidate takes Bloom as its first parent and the exact stable Orca release as its second parent. Keep that history by using a merge commit for the PR. Squashing or rebasing breaks the ancestry check. Do not copy the release's commits one at a time.

## Hosted operation

Only `main` in `bloomhq-dev/bloom` can publish candidates. PRs changing the sync implementation run a read-only preview against Orca main. The **Review Orca releases** workflow selects the highest stable desktop version among Orca's 100 most recent releases hourly at minute 17. It skips prerelease and mobile tags, existing PRs for the same version and new proposals while a sync PR is open. It can batch intermediate releases. Closing a PR skips that version. Run it manually with **preview** selected to inspect unreleased Orca main. Preview never creates a branch or PR. Nothing runs on a personal machine on a schedule.

The organization must allow the workflow to write repository contents and open PRs. With the default token, the workflow dispatches Check and Safety on the candidate branch before requesting review. GitHub can additionally ask for approval of PR-triggered runs. If organization policy blocks PR creation, the job fails with a compare link in the summary. Use that link to open the PR or fix the setting and rerun while main is unchanged. A repository-restricted `BLOOM_SYNC_TOKEN` with pull request write access can instead open the PR and trigger checks directly. The built-in token still pushes the branch. Never put a token in the checkout. The publisher runs only Bloom's trusted scripts and never checks out or executes the new upstream tree. It refuses a changed base and never force-pushes.

A clean stable replay proposes a review PR while the checks run. Require both before merging. Check includes types, lint, formatting, Bloom's names and the twelve test partitions. Keep the existing known-failure list under review. No releases are published and no server is updated.

A blocked release leaves an Actions report and fails the job before publication. The artifact contains `paths.csv`, `report.md`, the exact inputs in `review.json`, and a patch for the paths requiring decisions. An expected conflict in a development preview produces the same report without failing the preview. A conflict patch is **not** a release. Review all paths in the manifest, including deletions, binary files and cases where keeping Bloom yields no diff.

## Ownership policy

- Keep Bloom's automation, distribution scripts and assets, repository identity and private product namespaces. The exact list is in OWN and FILES in replay.py. Held upstream changes appear in the report. Review changes to those paths separately, especially fixes to packaging.
- Merge shared runtime, providers, bots, mobile, browser, sidebar and chat files by comparing both sides to the last accepted release. The Mac builder and DMG script must agree on that commit. Orca's release branches can diverge. The default merge base can therefore be older than the actual baseline.
- Reconcile the renderer's translation dictionaries and required English strings by key. A deletion colliding with an edit, two different changes to the same key, duplicate keys or an unfamiliar schema need review. All other conflicts are reported. A previously changed file becoming identical to upstream needs explicit review before retiring the customization.
- Review clean overlaps too. In particular verify that Bloom's server and desktop cannot update themselves to Orca, that the app retains Bloom identity, and that worker launches observe team rules. Test a real provider before claiming harness compatibility.

## Manual recovery

Use a full-history repository with Git supporting `merge-tree --merge-base` and Python 3. The deployment checkout can be shallow. Do not enable pushes from the personal Bloom Dev checkout. Run from the repository root with a clean index and the exact Bloom revision in the report. Fetch the release ref explicitly after confirming the tag in Orca's published releases. Replace vX.Y.Z below.

```sh
tag=vX.Y.Z
git fetch --no-tags https://github.com/stablyai/orca.git "refs/tags/$tag:refs/tags/$tag"
out=$(mktemp -d)
python3 blood/upstream/replay.py "$tag" --out "$out" --prepare
```

An exit status of 2 with a review manifest means there are decisions to make. The script has not moved any branch. Review the manifest first. Apply the patch only in a clean working directory matching the report. The patch covers the unresolved paths alone. It can include conflict markers. Keep the directory and its manifest for the second command.

```sh
git apply --check "$out/review.patch"
git apply "$out/review.patch"
# Resolve each listed file, stage the reviewed versions or deletions, and inspect the staged diff.
git diff --cached --check
python3 blood/upstream/replay.py "$tag" --out "$out" --prepare --reviewed-tree "$(git write-tree)"
```

The second invocation uses only the listed paths from the supplied tree, so any file left unchanged explicitly retains Bloom's version. It requires matching inputs and rejects remaining conflict markers. It recreates everything else from the original commits. The script creates only a new local `sync/orca-vX.Y.Z` branch, leaving the staged review in place. Verify both parents, both Mac pins and the resulting diff. A maintainer can publish the branch for a PR after review. The release runner does not change Bloom Dev, build a DMG or promote a build.

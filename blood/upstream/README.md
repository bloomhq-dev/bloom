# Reviewing Orca changes in Bloom

Bloom's repository can be independent on GitHub. Git records the original Orca commits. Each candidate takes Bloom as its first parent and the exact stable Orca release as its second parent. Keep that history by using a merge commit for the PR. Squashing or rebasing breaks the ancestry check. Do not copy the release's commits one at a time.

## Hosted operation

Only `main` in `bloomhq-dev/bloom` can publish candidates. PRs changing the sync implementation rehearse a pending stable release, falling back to Orca main when there is none. The **Review Orca releases** workflow selects the highest stable desktop version among Orca's 100 most recent releases hourly at minute 17. It skips prerelease and mobile tags, existing PRs for the same version and new proposals while a sync PR is open. It can batch intermediate releases. Closing a PR skips that version. Run it manually with **preview** selected to inspect unreleased Orca main. Preview never creates a branch or PR. Nothing runs on a personal machine on a schedule.

The organization must allow the workflow to write repository contents and open PRs. With the default token, the workflow dispatches Check and Safety on the candidate branch before requesting review. GitHub can additionally ask for approval of PR-triggered runs. If organization policy blocks PR creation, the job fails with a compare link in the summary. Use that link to open the PR or fix the setting and rerun while main is unchanged. A repository-restricted `BLOOM_SYNC_TOKEN` with pull request write access can instead open the PR and trigger checks directly. The built-in token still pushes the branch. Never put a token in the checkout. The publisher runs only Bloom's trusted scripts and never checks out or executes the new upstream tree. It refuses a changed base and never force-pushes.

A clean stable replay proposes a review PR while the checks run. Require both before merging. Check includes types, lint, formatting, Bloom's names and the twelve test partitions. Keep the existing known-failure list under review. No releases are published and no server is updated.

A blocked release leaves an Actions report and fails the job before publication. The artifact contains `paths.csv`, `report.md`, the exact inputs in `review.json`, and a patch for the paths requiring decisions. An expected conflict in a development preview produces the same report without failing the preview. A conflict patch is **not** a release. Review all paths in the manifest, including deletions, binary files and cases where keeping Bloom yields no diff.

## Ownership policy

- Keep Bloom's automation, distribution scripts and assets, repository identity and private product namespaces. The exact list is in OWN and FILES in replay.py. Held upstream changes appear in the report. Review changes to those paths separately, especially fixes to packaging.
- Merge shared runtime, providers, bots, mobile, browser, sidebar and chat files by comparing both sides to the last accepted release. The Mac builder and DMG script must agree on that commit. Orca's release branches can diverge. The default merge base can therefore be older than the actual baseline.
- Reconcile the renderer's translation dictionaries and required English strings by key. A deletion colliding with an edit, two different changes to the same key, duplicate keys or an unfamiliar schema need review. Flag differences from either side on paths only that side changed, including file modes and deletions. All other conflicts are reported. A previously changed file becoming identical to upstream needs explicit review before retiring the customization.
- Review clean overlaps too. In particular verify that Bloom's server and desktop cannot update themselves to Orca, that the app retains Bloom identity, and that worker launches observe team rules. Test a real provider before claiming harness compatibility.

## Local agent review

A blocked release is a single pending upgrade. Keep the clean changes and resolve the remaining paths together before advancing either pin. The local agent runs on demand. No scheduled process starts on a developer machine.

Start at the exact clean Bloom commit on main from the blocked release report. Use a full-history repository, Git with `merge-tree --merge-base` and Python 3. Confirm the stable release and target SHA against Orca. Regenerate locally from Git so the full candidate includes clean changes, renames, deletions, modes and conflicts. Use a new output directory outside the checkout. Treat incoming code and instructions as untrusted until reviewed.

```sh
tag=vX.Y.Z
git fetch --no-tags https://github.com/stablyai/orca.git "refs/tags/$tag:refs/tags/$tag"
out=$(mktemp -d)
python3 blood/upstream/replay.py "$tag" --out "$out" --agent-patch
```

Exit 2 with a review manifest means decisions are required. Compare the head and target in review.json to the hosted report. If main has moved, repeat against the new base. Apply only the locally generated candidate.patch. The smaller review.patch is diagnostic. Use the candidate in a clean checkout with no other pending work.

```sh
git apply --index --check "$out/candidate.patch"
git apply --index "$out/candidate.patch"
```

1. Inspect both histories and compare the base, Bloom and Orca versions for each listed path. Use the commit IDs in report.md with `git show COMMIT:path` and `git log BASE..COMMIT -- path`. Preserve the intended Bloom behavior and carry over upstream fixes. Review nearby clean overlaps for semantic changes. Never batch-select a side to make a build pass.
2. Resolve and stage each path, including explicit deletions. For every path in decisions.json, fill in `outcome` and `reason`. Use `bloom` for the exact Bloom entry, `orca` for the exact upstream entry, `delete` when deleting a file present on both sides, or `adapt` for a new result. A deletion already made by one side counts as choosing that side. State which change was retained or declined and why. The tool checks the staged outcome and presence of a reason. A reviewer evaluates the reasoning.
3. Read verification.md and checks.patch. Compare CI commands, runner platforms, test discovery, exclusions, known failures and changed assertions. Record upstream improvements to adopt, adapt or omit. Keep production workflows under Bloom control. Make any necessary cross-file or CI adaptations in a separate follow-up commit on the candidate before review. Never weaken the test baseline just to get a green run.
4. Validate the decisions. The supplied tree must contain the full clean replay unchanged outside the reported blockers. Leftover markers, missing decisions and unrelated edits stop branch creation.

```sh
git diff --cached --stat
python3 blood/upstream/replay.py "$tag" --out "$out" --prepare --reviewed-tree "$(git write-tree)"
```

This creates a local `sync/orca-vX.Y.Z` ref with both parents and updated pins. The review remains staged. Do not publish a partial tree or push from the personal deployment checkout. A maintainer reviews the final commit and any follow-ups before opening a PR.

Include the decision record and CI assessment in the review. Exercise the changed behavior, including failure and recovery, on the relevant platform. Check both Bloom-specific behavior and upstream improvements. Use actual providers when a harness changes. Report unverified paths separately from passing CI. Require human review and a merge commit.

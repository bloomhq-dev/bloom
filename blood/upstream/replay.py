"""Rehearse an Orca release without switching branches or touching the worktree."""
import argparse
import collections
import csv
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile

OWN = ('blood/', '.github/workflows/', '.github/actions/bloom-setup/', '.github/ISSUE_TEMPLATE/',
       'docs/bloom/', 'resources/bloom/', 'src/shared/bloom/', 'src/main/blood-sidebar/',
       'src/renderer/src/components/sidebar/blood/')
FILES = {'README.md', 'AGENTS.md', 'CLAUDE.md', '.github/CODEOWNERS', '.github/dependabot.yml',
         '.github/CONTRIBUTING.md', '.github/SECURITY.md', '.github/pull_request_template.md'}
PINS = ('blood/mac/bloom.py', 'blood/mac/dmg.sh')
LOCALES = re.compile(r'src/renderer/src/i18n/(?:locales/[\w-]+|en-runtime-required)\.json')
MISSING = object()


def git(*args, data=None, index=None, ok=(0,)):
    env = dict(os.environ)
    if index:
        env['GIT_INDEX_FILE'] = index
    p = subprocess.run(['git', *args], input=data, stdout=subprocess.PIPE, env=env)
    if p.returncode not in ok:
        raise SystemExit(f'git {args[0]} failed ({p.returncode})')
    return p.stdout.decode()


def rev(spec):
    return git('rev-parse', '--verify', '--end-of-options', spec).strip()


def read(commit, path):
    return git('show', f'{commit}:{path}')


def owned(path):
    return path in FILES or path.startswith(OWN)


def diff(a, b):
    fields = git('diff', '--no-renames', '--no-ext-diff', '--name-status', '-z', a, b).split('\0')
    return dict(zip(fields[1::2], fields[::2]))


def write_tree(tree, replacements):
    if not replacements:
        return tree
    with tempfile.TemporaryDirectory() as tmp:
        index = str(Path(tmp) / 'index')
        git('read-tree', tree, index=index)
        records = []
        for path, entry in replacements.items():
            if isinstance(entry, bytes):
                blob = git('hash-object', '-w', '--stdin', data=entry).strip()
                original = git('--literal-pathspecs', 'ls-tree', tree, '--', path)
                mode = original.split(' ', 1)[0] if original else '100644'
                if mode not in ('100644', '100755'):
                    raise SystemExit(f'Cannot edit a non-regular file at {path}')
                entry = f'{mode} blob {blob}'
            records.append(f"{entry or '0 ' + '0'*40}\t{path}\0")
        git('update-index', '-z', '--index-info', index=index, data=''.join(records).encode())
        return git('write-tree', '--missing-ok', index=index).strip()


def merge(base, head, target):
    out = git('merge-tree', '--write-tree', '--name-only', '-z', f'--merge-base={base}',
              head, target, ok=(0, 1))
    entries = out.split('\0\0', 1)[0].rstrip('\0').split('\0')
    return entries[0], set(entries[1:])


def unique(pairs):
    obj = dict(pairs)
    if len(pairs) != len(obj):
        raise ValueError('duplicate JSON keys')
    return obj


def reconcile(base, ours, theirs, conflicts, key=()):
    if ours == theirs or theirs == base:
        return ours
    if ours == base:
        return theirs
    if isinstance(ours, dict) and isinstance(theirs, dict) and (base is MISSING or isinstance(base, dict)):
        result = {}
        for name in dict.fromkeys([*theirs, *ours]):
            original = MISSING if base is MISSING else base.get(name, MISSING)
            value = reconcile(original, ours.get(name, MISSING), theirs.get(name, MISSING),
                              conflicts, (*key, name))
            if value is not MISSING:
                result[name] = value
        return result
    conflicts.append('.'.join(key))
    return ours


def catalog(base, head, target, path):
    def load(commit):
        text = read(commit, path)
        obj = json.loads(text, object_pairs_hook=unique)
        def strings(value):
            return isinstance(value, str) or (isinstance(value, dict) and all(map(strings, value.values())))
        if not isinstance(obj, dict) or not strings(obj):
            raise ValueError('unexpected catalog schema')
        return obj
    conflicts = []
    obj = reconcile(load(base), load(head), load(target), conflicts)
    return (json.dumps(obj, ensure_ascii=False, indent=2) + '\n').encode(), conflicts


def baseline(head):
    hashes = []
    for path, key in zip(PINS, ('ORCA', 'orca_commit')):
        found = re.findall(rf"""^{key} *= *['"]?([0-9a-f]{{40}})['"]? *$""", read(head, path), re.M)
        if len(found) != 1:
            raise SystemExit(f'Expected a single Orca pin in {path}')
        hashes.append(found[0])
    if hashes[0] != hashes[1]:
        raise SystemExit('Bloom Dev and DMG disagree about the Orca base')
    return hashes[0]


def area(path):
    count = 5 if path.startswith('src/renderer/src/components/') else 3 if path.startswith('src/') else 2
    return '/'.join(path.split('/')[:count])


def entries(tree):
    return {path: meta for row in git('ls-tree', '-rz', tree).split('\0') if row
            for meta, path in [row.split('\t', 1)]}


def export_diff(path, before, after, paths=()):
    with path.open('wb') as stream:
        subprocess.run(['git', '--literal-pathspecs', 'diff', '--binary', '--no-ext-diff',
                        '--no-renames', before, after, '--', *sorted(paths)], stdout=stream, check=True)


def resolution(folder, head, target, tree, blockers, reviewed, agent_patch):
    identity = dict(head=head, target=target, paths=sorted(blockers))
    plan = folder / 'review.json'
    decisions = folder / 'decisions.json'
    patch = folder / 'review.patch'
    if reviewed:
        if json.loads(plan.read_text()) != identity:
            raise SystemExit('Review does not match the current commits and paths')
        choices = json.loads(decisions.read_text(), object_pairs_hook=unique)
        if choices.keys() != blockers:
            raise SystemExit('Expected exactly one decision for each reported blocker')
        source = rev(reviewed + '^{tree}')
        extra = diff(tree, source).keys() - blockers
        if extra:
            raise SystemExit(f'Unreviewed differences outside blockers: {sorted(extra)[:8]}')
        selected, bloom, orca = map(entries, (source, head, target))
        for path in sorted(blockers):
            entry = selected.get(path)
            outcome = ('bloom' if entry == bloom.get(path) else 'orca' if entry == orca.get(path)
                       else 'delete' if entry is None else 'adapt')
            choice = choices[path]
            if choice.get('outcome') != outcome or not choice.get('reason', '').strip():
                raise SystemExit(f'Expected outcome {outcome} and a reason for {path}')
            if entry and entry.startswith('100'):
                content = subprocess.check_output(['git', 'cat-file', 'blob', entry.split()[-1]])
                if re.search(rb'(?m)^(?:<{7}|>{7})(?: |$)', content):
                    raise SystemExit(f'Unresolved conflict markers in {path}')
        return source
    plan.write_text(json.dumps(identity, indent=2) + '\n')
    if not (blockers and agent_patch):
        (folder / 'candidate.patch').unlink(missing_ok=True)
    if blockers:
        export_diff(patch, head, tree, blockers)
        if not decisions.exists():
            choices = {path: dict(outcome='', reason='') for path in sorted(blockers)}
            decisions.write_text(json.dumps(choices, indent=2) + '\n')
        if agent_patch:
            export_diff(folder / 'candidate.patch', head, tree)
    elif patch.exists():
        patch.unlink()
    return tree


def verification_changes(folder, base, target, incoming):
    paths = {p for p in incoming if p.startswith(('.github/workflows/', '.github/actions/',
             'config/scripts/ci/', 'config/scripts/preflight/', 'config/scripts/test-runtime/',
             'config/scripts/static-analysis/', 'config/vitest', 'blood/checks/'))
             or p in ('package.json', 'pnpm-workspace.yaml', 'mobile/package.json')}
    tests = sorted(p for p in incoming if re.search(r'[.](?:test|spec)[.]|^tests/|/__tests__/', p))
    if paths:
        export_diff(folder / 'checks.patch', base, target, paths)
    else:
        (folder / 'checks.patch').unlink(missing_ok=True)
    lines = ['# Verification review', '',
             'Compare upstream check changes with Bloom Check and Safety. Record what to adopt, '
             'adapt or omit and why. Review removed tests, exclusions and known failures. '
             'Run focused behavior checks for both products, including a real provider where relevant.',
             '', '## Check changes', '']
    lines.extend(f'- {incoming[p]} `{p}`' for p in sorted(paths))
    lines.extend(['', '## Test changes', ''])
    lines.extend(f'- {incoming[p]} `{p}`' for p in tests)
    (folder / 'verification.md').write_text('\n'.join(lines) + '\n')
    return f'Inspect verification.md for {len(paths)} check-related files and {len(tests)} test paths.'


def report(folder, base, head, target, ours, incoming, raw, excluded, conflicts, resolved, keys, lost):
    folder.mkdir(parents=True, exist_ok=True)
    checks = verification_changes(folder, base, target, incoming)
    overlap = ours.keys() & incoming.keys()
    with (folder / 'paths.csv').open('w', newline='') as f:
        rows = csv.writer(f)
        rows.writerow(['path', 'Bloom', 'Orca', 'classification', 'raw conflict', 'area'])
        for p in sorted(ours.keys() | incoming.keys()):
            kind = ('held' if p in excluded else 'conflict' if p in conflicts else 'review loss' if p in lost
                    else 'catalog' if p in resolved else 'merged overlap' if p in overlap
                    else 'incoming' if p in incoming else 'Bloom only')
            safe = "'" if p.startswith(('=', '+', '-', '@', '\t', '\r')) else ''
            rows.writerow([safe + p, ours.get(p), incoming.get(p), kind, p in raw, safe + area(p)])
    blockers = conflicts | lost
    lines = ['# Orca integration preview', '', f'Bloom `{head}` · base `{base}` · target `{target}`', '',
             f'Bloom differs on **{len(ours)}** paths. Orca changed **{len(incoming)}** paths. '
             f'**{len(overlap)}** overlap before applying ownership rules.', '',
             f'Git reported **{len(raw)}** conflicting paths. Held **{len(excluded)}** incoming paths '
             f'and resolved **{len(resolved)}** catalogs by key. **{len(conflicts)}** conflicts remain. '
             f'**{len(lost)}** fork differences need a retirement decision.', '',
             checks, '', '## Review first', '']
    for name, count in collections.Counter(map(area, sorted(blockers))).most_common(15):
        lines.append(f'- {count} in `{name}`')
    for title, paths in [('Conflicts', conflicts), ('Potentially retired Bloom changes', lost),
                         ('Held upstream changes', excluded), ('Catalogs reconciled by key', resolved)]:
        lines.extend(['', '## ' + title, ''])
        for p in sorted(paths):
            lines.append(f'- `{p}`')
            lines.extend(f'  - `{key}`' for key in keys.get(p, []))
    lines += ['', 'See paths.csv for all changes, including clean overlaps that still require behavior checks.']
    (folder / 'report.md').write_text('\n'.join(lines) + '\n')
    print('\n'.join(lines[:7]))


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('target', help='Orca ref to preview')
    cli.add_argument('--head', default='HEAD')
    cli.add_argument('--out', type=Path, required=True)
    cli.add_argument('--prepare', action='store_true', help='Create a local branch for a clean stable tag')
    cli.add_argument('--agent-patch', action='store_true', help='Export the full local conflict workspace')
    cli.add_argument('--reviewed-tree', help='Validate the entire resolved candidate and its decisions')
    args = cli.parse_args()
    head, target = (rev(r + '^{commit}') for r in (args.head, args.target))
    base = baseline(head)
    git('merge-base', '--is-ancestor', base, head)
    if args.reviewed_tree and not args.prepare:
        raise SystemExit('--reviewed-tree requires --prepare')
    if args.prepare:
        if head != rev('HEAD') or not re.fullmatch(r'v\d+\.\d+\.\d+', args.target):
            raise SystemExit('Prepare only a stable tag from HEAD')
        version = json.loads(read(target, 'package.json'))['version']
        old = json.loads(read(base, 'package.json'))['version']
        if (target != rev('refs/tags/' + args.target + '^{commit}') or args.target != 'v' + version
                or tuple(map(int, version.split('.'))) <= tuple(map(int, old.split('.')))):
            raise SystemExit('Expected a newer, correctly versioned Orca release')
    ours, incoming = diff(base, head), diff(base, target)
    tree, raw = merge(base, head, target)
    excluded = {p for p in incoming if owned(p)}
    conflicts = raw.copy()
    if excluded:
        original = entries(base)
        masked = write_tree(target, {p: original.get(p) for p in excluded})
        snapshot = git('commit-tree', masked, '-m', 'Temporary Orca tree with Bloom exclusions').strip()
        tree, conflicts = merge(base, head, snapshot)
    patches, keys = {}, {}
    for path in sorted(ours.keys() & incoming.keys()):
        if LOCALES.fullmatch(path) and ours[path] == incoming[path] == 'M':
            try:
                content, divergent = catalog(base, head, target, path)
            except ValueError as exc:
                divergent = [str(exc)]
            if divergent:
                conflicts.add(path)
                keys[path] = divergent
            elif path in conflicts:
                conflicts.remove(path)
                patches[path] = content
    tree = write_tree(tree, patches)
    changed = diff(head, tree)
    conflicts.update(p for p in changed if owned(p))
    diff_from_target = diff(target, tree)
    # Renames can redirect an upstream-only change. Never silently accept a different blob or mode.
    conflicts.update((incoming.keys() - ours.keys() - excluded) & diff_from_target.keys())
    conflicts.update((ours.keys() - incoming.keys()) & changed.keys())
    lost = {p for p in ours.keys() & incoming.keys() if p not in excluded and p not in conflicts
            and p in changed and p not in diff_from_target}
    if args.reviewed_tree and not (conflicts or lost):
        raise SystemExit('No conflicts require resolution')
    if (args.out / 'decisions.json').exists():
        previous = json.loads((args.out / 'review.json').read_text())
        if previous != dict(head=head, target=target, paths=sorted(conflicts | lost)):
            raise SystemExit('Use a new review directory for different inputs')
    report(args.out, base, head, target, ours, incoming, raw, excluded, conflicts, patches, keys, lost)
    tree = resolution(args.out, head, target, tree, conflicts | lost, args.reviewed_tree, args.agent_patch)
    if (conflicts or lost) and not args.reviewed_tree:
        return 2
    if args.prepare:
        edits = {p: read(head, p).replace(base, target).encode() for p in PINS}
        doc = 'blood/mac/README.md'
        text = read(head, doc).replace(base, target).replace(f'{old} (`{base[:9]}`)', f'{version} (`{target[:9]}`)')
        edits[doc] = text.encode()
        edits['README.md'] = read(head, 'README.md').replace('now contains Orca ' + old,
                                                              'now contains Orca ' + version).encode()
        tree = write_tree(tree, edits)
        branch = 'sync/orca-' + args.target
        commit = git('commit-tree', tree, '-p', head, '-p', target, '-m', 'Merge Orca ' + args.target + ' into Bloom').strip()
        for pin in PINS:
            if git('ls-tree', head, pin).split()[0] != git('ls-tree', commit, pin).split()[0]:
                raise SystemExit(f'File mode changed for {pin}')
        if baseline(commit) != target:
            raise SystemExit('Candidate pin verification failed')
        if json.loads(read(commit, 'package.json'))['version'] != version:
            raise SystemExit('Package version differs from the release')
        git('diff', '--quiet', head, commit, '--', '.github/workflows', '.github/actions/bloom-setup')
        git('diff', '--check', head, commit, '--', '.', ':(exclude)mobile/patches/*.patch')
        git('update-ref', 'refs/heads/' + branch, commit, '')
        print(branch, commit)
    return 0


if __name__ == '__main__':
    raise SystemExit(main())

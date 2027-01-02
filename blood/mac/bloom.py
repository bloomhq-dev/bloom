#!/usr/bin/env python3
"""Bloom is the daily app; Bloom Dev is the app to try changes in. Both are made from this checkout.

  dev [--open]             builds this checkout into Bloom Dev, opens it without a window to see that it opens well, runs
                           the checks and closes it again; --open leaves it open, and so does a person or agent using it
  promote                  puts the build that is in Bloom Dev into Bloom, after asking
  rollback [--data]        puts the version before back into Bloom, after asking; threads stay as they are today,
                           unless --data also brings back the threads and settings from that moment
  bloom status             what is in both, and how the last promote or rollback ended
  bloom setup              makes the four commands in ~/.local/bin and guards this checkout against pushing

Without a terminal to ask in, promote and rollback need --yes COMMIT, which only the person may order.
--pair FOLDER works on practice copies in that folder instead: bloom, orca-bloom-test and orca-dev-test."""
import ctypes, datetime, fcntl, hashlib, json, os, pwd, re, shlex, shutil, signal, sqlite3, subprocess, sys, time

# The Orca commit that this work is on; the tests that came with our own changes are the ones after it.
ORCA = '7ab6a84d2861e2ce12952b36a4c42b488b8d8674'
HERE = os.path.dirname(os.path.realpath(__file__))
person = pwd.getpwuid(os.getuid())
# A terminal in Bloom has Bloom's home folder in HOME.
REAL = person.pw_dir
WAIT = 15 * 60
# The app makes this file when a person goes to it after `dev` opened it behind their work.
VISITED = 'visited'

# What a new Bloom Dev takes over from Bloom, and nothing else: how the window looks.
LOOK = {
    'settings': '''theme experimentalUnifiedSidebar experimentalBloodSidebar unifiedSidebarView nativeChatAppearance
        agentDefaultSurface leftSidebarAppearanceMode leftSidebarTintColor leftSidebarTintOpacity appFontFamily terminalFontFamily terminalFontSize
        terminalFontWeight terminalThemeDark terminalThemeLight terminalUseSeparateLightTheme showTitlebarAppName showTasksButton
        showAutomationsButton showArtifactsButton showSkillsButton showPluginsButton showMobileButton claudeCodeThemeSyncOffer'''.split(),
    'ui': '''sidebarOpen sidebarWidth sidebarProjectsFirst sidebarThreadsPosition sidebarThreadsSizedWithoutProjects groupBy sortBy agentsGroupBy
        rightSidebarOpen rightSidebarTab rightSidebarExplorerView rightSidebarWidth uiZoomLevel appRailIntroSeen windowBounds windowMaximized
        statusBarCompactChangeNoticeDismissed usagePercentageDisplayChangeNoticeDismissed'''.split(),
}


class Stop(Exception):
    pass


def say(text=''):
    print(text, flush=True)


def clean_path():
    """The caller's search path without what an Orca, Bloom or Bloom Dev put there for its own terminals."""
    own = [f'{REAL}/Applications/OrcaBlood/', f'{REAL}/Applications/BloomDev/', '/Applications/Orca.app/', '/orca-bloom-test/', '/orca-dev-test/',
           f'{REAL}/Library/Application Support/']
    kept = [each for each in os.environ.get('PATH', '').split(':') if each.startswith('/') and not any(part in each + '/' for part in own)]
    return ':'.join(dict.fromkeys(kept + ['/usr/local/bin', '/usr/bin', '/bin', '/usr/sbin', '/sbin']))


ENV = {'HOME': REAL, 'USER': person.pw_name, 'LOGNAME': person.pw_name, 'SHELL': person.pw_shell, 'LANG': os.environ.get('LANG', 'en_US.UTF-8'),
       'TERM': os.environ.get('TERM', 'dumb'), 'TMPDIR': os.confstr(65537) or '/tmp', 'PATH': clean_path()}


def out(*command, **more):
    return subprocess.run(command, env=ENV, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, **more)


class Copy:
    def __init__(self, *args):
        self.args = list(args)
        found = out('/bin/bash', '-c', '. "$0"; place "$@"; printf "%s\\n" "$root" "$name" "$old" "$test"', f'{HERE}/place.sh', *args)
        if found.returncode:
            raise Stop(found.stderr.strip())
        self.root, self.name, self.old, self.test = found.stdout.split('\n')[:4]

    def at(self, *parts):
        return os.path.join(self.root, *parts)

    def processes(self, *starts):
        rows = [line.strip().split(None, 1) for line in out('/bin/ps', '-axo', 'pid=,command=').stdout.splitlines()]
        return [(int(row[0]), row[1]) for row in rows if len(row) == 2 and row[1].startswith(starts)]

    def app(self):
        """The app itself; its helper for terminals outlives it on purpose and does not count."""
        starts = tuple(self.at(f'{name}.app/') for name in (self.name, self.old))
        return [pid for pid, command in self.processes(*starts) if '--use-mock-keychain' in command]

    def helpers(self):
        return [pid for pid, _ in self.processes(self.at(f'{self.name}.app/'), self.at(f'{self.old}.app/'), self.at('data/'))]

    def file(self, folder=None):
        for name in (self.name, self.old):
            if os.path.isdir(os.path.join(folder or self.root, f'{name}.app')):
                return f'{name}.app'

    def orca(self, *args):
        answer = out(self.at('data/cli/bin/orca'), *args, '--json', timeout=20)
        return json.loads(answer.stdout)['result']

    def record(self):
        return read(self.at('build.json')) or {'commit': out('git', '-C', self.at('code'), 'rev-parse', 'HEAD').stdout.strip()}

    def open(self, behind=False):
        # Right after an app ends, macOS can still take it for running, and then opening it does nothing.
        for _ in range(8):
            how = 'ORCA_BACKGROUND_LAUNCH=1' if self.test else 'BLOOM_OPEN_BEHIND=1' if behind else ''
            out('/usr/bin/open', '-g', *(['--env', how] if how else []), self.at(self.file()))
            if until(self.app, 4):
                return

    def quit(self):
        for pid in self.app():
            os.kill(pid, signal.SIGTERM)
        return until(lambda: not self.app(), 30)

    def end(self):
        """Everything of this copy, the terminals it left open included."""
        for how in (signal.SIGTERM, signal.SIGKILL):
            for pid in self.helpers():
                try:
                    os.kill(pid, how)
                except ProcessLookupError:
                    pass
            if until(lambda: not self.helpers(), 3):
                return
        raise Stop(f'some programs of {self.name} do not end')

    def well(self):
        """Whether the app is there, answers, has a window with its page in it, and stays."""
        def answers():
            try:
                state = self.orca('status')
                return state['runtime']['state'] == state['graph']['state'] == 'ready' and state['app']['desktopWindowStatus'] == 'available'
            except Exception:
                return False
        if not until(self.app, 15) or not until(lambda: answers() or not self.app(), 60) or not self.app():
            return False
        time.sleep(6)
        return bool(self.app()) and answers()

    def busy(self, but=(), state='working'):
        """Agents that work in it now, or that are in another state."""
        if not self.app():
            return []
        try:
            agents = self.orca('agent', 'list', '--state', state)['agents']
        except Exception:
            raise Stop(f'{self.name} is open but does not say whether an agent works in it.')
        return [each for each in agents if each.get('orcaSessionId') not in but and each.get('paneKey') not in but]


    def used(self):
        """Why it has to stay open, or nothing."""
        if os.path.exists(self.at(VISITED)):
            return 'you went to it'
        try:
            working = [each for state in ('working', 'blocked', 'waiting') for each in self.busy(state=state)]
        except Stop:
            return 'it does not say whether an agent works in it'
        return f'{len(working)} agent(s) run in it' if working else ''


def until(done, seconds):
    end = time.monotonic() + seconds
    while not done():
        if time.monotonic() > end:
            return False
        time.sleep(0.2)
    return True


def read(path):
    try:
        with open(path) as file:
            return json.load(file)
    except FileNotFoundError:
        return None


def write(path, value):
    with open(path + '.part', 'w') as file:
        json.dump(value, file, indent=1)
    os.replace(path + '.part', path)


def remove(path):
    if os.path.lexists(path):
        subprocess.run(['/bin/chmod', '-R', 'u+w', path], stderr=subprocess.DEVNULL)
        shutil.rmtree(path) if os.path.isdir(path) and not os.path.islink(path) else os.unlink(path)


libc = ctypes.CDLL(None, use_errno=True)


def clone(source, target):
    """A copy that takes no space until one of the two changes. A disk that cannot do it gets a normal copy."""
    if libc.clonefile(os.fsencode(source), os.fsencode(target), 0) == 0:
        return
    remove(target)
    # Open sockets are not copied, and cp calls that a failure.
    lost = [line for line in out('/bin/cp', '-cRp', source, target).stderr.splitlines() if 'socket' not in line]
    if lost:
        raise Stop(f'copying {source} failed: {lost[0]}')


def copy_code(source, target):
    remove(target)
    os.makedirs(target)
    for name in os.listdir(source):
        if name not in ('.git', '.omc', '.tmp', '.cache', '.DS_Store', 'tests', 'cloud', 'mobile'):
            clone(os.path.join(source, name), os.path.join(target, name))


def print_of(code):
    """One number for what runs: the built app and the scripts that make it an app."""
    total = hashlib.sha256()
    for top in ('out', 'blood/mac', 'package.json', 'pnpm-lock.yaml'):
        top = os.path.join(code, top)
        files = [top] if os.path.isfile(top) else sorted(os.path.join(at, name) for at, _, names in os.walk(top) for name in names if '__pycache__' not in at)
        for path in files:
            with open(path, 'rb') as file:
                total.update(os.path.relpath(path, code).encode() + b'\0' + hashlib.sha256(file.read()).digest())
    return total.hexdigest()


def lock(copy, name):
    os.makedirs(copy.root, exist_ok=True)
    file = open(copy.at(name), 'w')
    try:
        fcntl.flock(file, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError:
        raise Stop(f'another dev, promote or rollback is busy with {copy.name}.')
    os.set_inheritable(file.fileno(), True)
    return file


class Pair:
    def __init__(self, folder):
        if folder is not None:
            if not os.path.isabs(folder) or not os.path.isdir(folder):
                raise Stop('--pair needs the full path of a folder with practice copies.')
            self.source = f'{folder}/bloom'
            self.bloom, self.dev = Copy('--test', f'{folder}/orca-bloom-test', '--apart'), Copy('--test', f'{folder}/orca-dev-test', '--apart')
        else:
            self.source = f'{REAL}/bloom'
            self.bloom, self.dev = Copy(), Copy('--dev')

    def git(self, *args):
        answer = out('git', '-C', self.source, *args)
        if answer.returncode:
            raise Stop(f'git {args[0]}: {answer.stderr.strip()}')
        return answer.stdout.strip()


def look_like(bloom, copy):
    """Before its first start, a new Bloom Dev gets the look of Bloom, whose data is only read."""
    if os.path.exists(copy.at('data/profiles')):
        return
    first, seen = read(copy.at('data/orca-data.json')), {}
    try:
        # immutable: opening it makes no files next to it.
        saved = sqlite3.connect(f'file:{bloom.at("data/profiles/local-default/profile-state.db")}?immutable=1', uri=True)
        seen = {domain: json.loads(payload) for domain, payload in saved.execute("select domain, payload from profile_state_documents where domain in ('settings', 'ui')")}
        saved.close()
    except (sqlite3.Error, ValueError):
        say(f'The look of {bloom.name} could not be read; {copy.name} starts in Studio.')
    # Else Orca takes these for the settings of an older version and resets two of them.
    first['ui']['_sortBySmartMigrated'] = True
    first['chatUiLaunchTipAudience'] = {'version': 1, 'membership': 'excluded', 'basis': 'new-profile'}
    for part, names in LOOK.items():
        first[part].update({name: seen[part][name] for name in names if name in seen.get(part, {})})
    write(copy.at('data/orca-data.json'), first)


def dev(pair, stays):
    source, copy = pair.source, pair.dev
    here = out('git', 'rev-parse', '--show-toplevel', '--git-common-dir').stdout.split('\n')
    if here[0] and os.path.realpath(here[0]) != os.path.realpath(source) and os.path.realpath(here[1]) == os.path.realpath(pair.git('rev-parse', '--path-format=absolute', '--git-common-dir')):
        raise Stop(f'you are in {here[0]}, but Bloom Dev is built from {source}. Bring the change there first.')
    held = lock(copy, '.busy')
    state = lambda: (pair.git('rev-parse', 'HEAD'), pair.git('status', '--porcelain'))
    before, was_open = state(), bool(copy.app())
    label = subprocess.run(['/usr/bin/git', '-C', source, 'log', '-1', '--format=%h %s'], env=ENV, capture_output=True, text=True).stdout.strip()
    say(f'Building {copy.name} from {label}' + (', with changes that are not committed' if before[1] else ''))
    command = [f'{source}/blood/mac/build.sh', *copy.args]
    timer = f'{REAL}/orca/tools/timed-build.py'
    if os.path.exists(timer):
        command = ['/usr/bin/python3', timer, copy.name, before[0], *command]
    if subprocess.run(['/usr/bin/caffeinate', '-i', *command], env=ENV).returncode:
        raise Stop('the build failed; the reason is above.')
    same = state() == before
    record = {'commit': before[0], 'committed': same and not before[1], 'built': stamp(), 'print': print_of(copy.at('code')), 'checks': 'running'}
    write(copy.at('build.json'), record)
    look_like(pair.bloom, copy)
    remove(copy.at(VISITED))
    copy.open(behind=True)
    say(f'\n{copy.name} opens without a window, to see that it opens well. '
        + ('Click it in the Dock to see it.' if stays or was_open else 'It closes by itself after the checks; click it in the Dock to see it and keep it open.') + ' The checks run now.')
    failed = checks(pair)
    record['opens'] = copy.well()
    if state() != before:
        record['committed'] = False
    record['checks'] = 'failed: ' + ', '.join(failed) if failed else 'passed'
    write(copy.at('build.json'), record)
    used = 'you asked for it with --open' if stays else 'it was open before, too' if was_open else copy.used() if record['opens'] else ''
    closed = not used and copy.quit()
    if closed:
        copy.end()
    if not record['opens']:
        raise Stop(f'{copy.name} was built but does not open well. Its log: {copy.at("data/logs")}')
    say(f'\n{copy.name} opens well' + (' and is closed again; `dev --open` leaves it open, and its icon opens it.' if closed else f' and stays open, because {used}.' if used else ', but does not close.')
        + f' Checks {record["checks"]}.')
    if not record['committed']:
        say('This build holds changes that are not committed, or that came while it was made: commit and run dev again before a promote.')
    return 1 if failed else 0


def checks(pair):
    code, node = pair.source, next(each for each in sorted(os.listdir(pair.dev.at('tools')), reverse=True) if each.startswith('node-v') and not each.endswith('.gz'))
    env = {**ENV, 'HOME': pair.dev.at('build-home'), 'CI': '1', 'HUSKY': '0',
           'PATH': f'{pair.dev.at("tools/pnpm/node_modules/.bin")}:{pair.dev.at("tools", node, "bin")}:/usr/bin:/bin:/usr/sbin:/sbin'}
    changed = [each for each in pair.git('diff', '--name-only', '--diff-filter=d', ORCA, 'HEAD').split('\n') if re.search(r'\.(ts|tsx|mjs|cjs)$', each)]
    tests = [each for each in changed if each.endswith('.test.ts') and '.performance.' not in each]
    lint = [each for each in changed if each.startswith('src/')]
    first = {'types of the main program': ['pnpm', 'tc:node'], 'types of the window': ['pnpm', 'tc:web'], 'types of the command': ['pnpm', 'tc:cli'],
             'lint': ['pnpm', 'exec', 'oxlint', '--threads=2', *lint], 'format': ['pnpm', 'exec', 'oxfmt', '--threads=2', '--check', *lint]}
    start = lambda group: {name: subprocess.Popen(command, cwd=code, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True) for name, command in group.items()}
    failed = []
    # build.sh goes on without it, but then no machine in the cloud can start.
    if not os.path.isdir(f'{code}/out/orcad-template'):
        say(f'   FAILED  the Linux server for cloud machines; the end of {pair.dev.at("build.log")} says why')
        failed.append('the Linux server for cloud machines')

    def finish(running):
        for name, one in running.items():
            text = one.communicate()[0]
            say(f'   {"ok     " if one.returncode == 0 else "FAILED "} {name}')
            if one.returncode:
                failed.append(name)
                say('\n'.join(text.splitlines()[-25:]))

    # The slowest of the quick ones, and it only reads: nothing waits for it.
    names = start({'the name Bloom in every text': ['pnpm', 'check:bloom-name', '--built']})
    finish(start(first))
    # The tests rebuild Orca's native parts for Node, so they come after the rest.
    finish(start({'tests': ['pnpm', 'test', *tests, '--maxWorkers=2']}))
    finish(names)
    return failed


def stamp():
    return datetime.datetime.now().strftime('%Y-%m-%d %H:%M:%S')


def caller():
    """The agent that runs this command, which is at work by definition."""
    return tuple(filter(None, (os.environ.get('ORCA_AGENT_SESSION_ID'), os.environ.get('ORCA_PANE_KEY'))))


def refuse_when_busy(copy, back=False):
    if not copy.app() and copy.helpers():
        left = f'{copy.name} is closed, but terminals of it may still run, with an agent at work.'
        # A version that does not open cannot be looked into; then going back has to be possible.
        if not back:
            raise Stop(f'{left} Open {copy.name}, and look or choose Quit Completely in its menu.')
        say(f'\n{left} They end now.')
    busy = copy.busy(caller())
    if busy:
        raise Stop(f'{len(busy)} agent(s) work in {copy.name}:\n' + '\n'.join(f'   {each.get("workspace")}: {each.get("title")}' for each in busy) + '\nWait until they are done.')
    asking = [each for state in ('blocked', 'waiting') for each in copy.busy(caller(), state)]
    if asking:
        say(f'\n{len(asking)} agent(s) wait for an answer from you; they stop, and their question with them:\n' + '\n'.join(f'   {each.get("workspace")}: {each.get("title")}' for each in asking))


def confirm(word, commit, yes):
    if yes is not None:
        if len(yes) < 7 or not commit.startswith(yes):
            raise Stop(f'--yes names {yes}, but this is about {commit[:8]}. Nothing changed.')
    elif sys.stdin.isatty():
        if input(f'Type {word} to go on: ').strip() != word:
            raise Stop('nothing changed.')
    else:
        raise Stop(f'nothing changed. An agent may go on only when the person asked for this {word} in so many words, with: {word} --yes {commit[:8]}')


def promote(pair, yes):
    bloom, made = pair.bloom, read(pair.dev.at('build.json'))
    held, still = lock(bloom, '.busy'), lock(pair.dev, '.busy')
    settle(bloom)
    if os.path.isdir(bloom.at('aside')):
        raise Stop('an earlier promote or rollback was cut off. Run rollback first; it puts back what was there.')
    if not made:
        raise Stop('there is no build in Bloom Dev; run dev first.')
    if not made['committed']:
        raise Stop('the build in Bloom Dev holds changes that were not committed. Commit, run dev, look at it, and promote that.')
    if made['checks'] != 'passed':
        raise Stop(f'the checks of the build in Bloom Dev: {made["checks"]}.')
    if not made.get('opens'):
        raise Stop('the build in Bloom Dev did not open well.')
    if print_of(pair.dev.at('code')) != made['print']:
        raise Stop('the files of Bloom Dev changed after its build; run dev again.')
    now = bloom.record()['commit']
    if now == made['commit']:
        raise Stop(f'Bloom already has {now[:8]}.')
    say(f'{bloom.name} has   {pair.git("log", "-1", "--format=%h %s", now)}\nIt gets    {pair.git("log", "-1", "--format=%h %s", made["commit"])}\n')
    for title, span in (('New:', f'{now}..{made["commit"]}'), ('GONE, because this build does not have it:', f'{made["commit"]}..{now}')):
        lines = pair.git('log', '--format=%h %s', span)
        if lines:
            say(title + '\n   ' + lines.replace('\n', '\n   '))
    say('   ' + (pair.git('diff', '--shortstat', now, made['commit']) or 'no difference in files'))
    refuse_when_busy(bloom)
    if yes is None:
        say(f'\n{bloom.name} closes, with every terminal in it, and comes back by itself. Chats, settings and sign-ins stay.')
    confirm('promote', made['commit'], yes)
    remove(bloom.at('next'))
    os.makedirs(bloom.at('next'))
    clone(pair.dev.at('code'), bloom.at('next/code'))
    for name in os.listdir(pair.dev.at('tools')):
        if not os.path.exists(bloom.at('tools', name)):
            os.makedirs(bloom.at('tools'), exist_ok=True)
            clone(pair.dev.at('tools', name), bloom.at('tools', name))
    os.makedirs(bloom.at('build-home'), exist_ok=True)
    made_app = out(bloom.at('next/code/blood/mac/make-app.sh'), bloom.at('next'), *bloom.args)
    if made_app.returncode or not bloom.file(bloom.at('next')):
        raise Stop('making the app failed; Bloom is as it was:\n' + made_app.stderr[-2000:])
    write(bloom.at('next/build.json'), {**made, 'promoted': stamp()})
    still.close()
    leave(bloom, {'what': 'promote', 'commit': made['commit'], 'data': None}, held)


def rollback(pair, yes, data):
    bloom = pair.bloom
    held = lock(bloom, '.busy')
    settle(bloom)
    if os.path.isdir(bloom.at('aside')):
        info = read(bloom.at('aside/info.json'))
        say('An earlier promote or rollback was cut off, for example by a restart of the Mac. This puts back the version,\n'
            f'the threads and the settings from before it. Threads made since then are kept in {bloom.at("saved-data")}, but Bloom does not show them.')
        refuse_when_busy(bloom, back=True)
        confirm('rollback', info['commit'], yes)
        remove(bloom.at('next'))
        os.makedirs(bloom.at('next'))
        return leave(bloom, {'what': 'rollback', 'commit': info['commit'], 'data': None, 'recover': True}, held)
    # The first copy with this name was kept by hand, next to it.
    before = next((each for each in (bloom.at('previous'), bloom.root + '-before-bloom') if os.path.isdir(f'{each}/code')), None)
    if not before:
        raise Stop('there is no version before this one.')
    info = read(f'{before}/info.json') or {'commit': out('git', '-C', f'{before}/code', 'rev-parse', 'HEAD').stdout.strip(), 'data': f'{before}/data'}
    name = lambda commit: out('git', '-C', pair.source, 'log', '-1', '--format=%h %s', commit).stdout.strip() or commit[:8]
    say(f'{bloom.name} has       {name(bloom.record()["commit"])}\nIt goes back to {name(info["commit"])}\n')
    if data:
        if not os.path.isdir(info['data'] or ''):
            raise Stop('the threads and settings of that moment are not there any more; leave out --data.')
        say('Threads and settings also go back to that moment. What was made since then is no longer in Bloom; it is kept in\n'
            f'{bloom.at("saved-data")}, but Bloom does not show it.')
    else:
        say('Threads and settings stay as they are today, also threads made since then. An older version can fail to read what a\n'
            'newer one wrote. If it does not open, Bloom goes back to the version of now by itself.')
    say('Projects, files and sign-ins (the folder home) stay as they are, either way.')
    if not os.path.isfile(f'{before}/code/src/main/bots/services/service-gate.ts'):
        say('That version has no Services: there every bot uses all its services again without asking.'
            + (' The choices you made since then are lost.' if data else ' Your choices are kept, and count again once Bloom is back on this version or a later one.'))
    refuse_when_busy(bloom, back=True)
    confirm('rollback', info['commit'], yes)
    remove(bloom.at('next'))
    os.makedirs(bloom.at('next'))
    app = bloom.file(before)
    clone(f'{before}/code', bloom.at('next/code'))
    clone(f'{before}/{app}', bloom.at('next', app))
    write(bloom.at('next/build.json'), read(f'{before}/build.json') or {'commit': info['commit']})
    leave(bloom, {'what': 'rollback', 'commit': info['commit'], 'data': info['data'] if data else None}, held)


def leave(bloom, plan, held):
    """The rest runs apart from the caller: Bloom closes, and the terminal or agent this was asked in closes with it."""
    write(bloom.at('next/plan.json'), plan)
    write(bloom.at('last.json'), {**plan, 'result': 'waiting for the agents in Bloom to finish', 'at': stamp()})
    # A copy of its own: the code folders change places while it runs.
    shutil.copytree(HERE, bloom.at('next/run'), ignore=shutil.ignore_patterns('__pycache__', '*.icns'))
    log = open(bloom.at('promote.log'), 'a')
    if os.fork() == 0:
        os.setsid()
        if os.fork() == 0:
            os.chdir('/')
            for number, file in ((0, open('/dev/null')), (1, log), (2, log)):
                os.dup2(file.fileno(), number)
            os.execve('/usr/bin/python3', ['python3', bloom.at('next/run/bloom.py'), 'finish', *bloom.args], {**ENV, 'BLOOM_LOCK': str(held.fileno())})
        os._exit(0)
    os.wait()
    say(f'\nStarted. {bloom.name} closes in a moment and comes back by itself, within about a minute.')
    if caller():
        say(f'You are an agent: end your turn now. {bloom.name} only closes once no agent works in it.')
    say('How it ended: bloom status')


def finish(bloom):
    plan = read(bloom.at('next/plan.json'))
    def result(text):
        say(f'{stamp()}  {plan["what"]} {plan["commit"][:8]}: {text}')
        write(bloom.at('last.json'), {**plan, 'result': text, 'at': stamp()})
    def after(text):
        try:
            bloom.open()
            opened = bloom.well()
        except Exception:
            opened = False
        result(text + (' Bloom is open.' if opened else ' BUT BLOOM DOES NOT OPEN.'))
    try:
        # Twice in a row, so that an agent between two steps of its work is not taken for one that is done.
        quiet = lambda: not bloom.busy() and (time.sleep(3) or not bloom.busy())
        if not until(quiet, WAIT):
            return result('NOT DONE. An agent kept working in Bloom, so nothing was changed.')
        if not bloom.quit():
            return result('NOT DONE. Bloom did not close, so nothing was changed.')
        bloom.end()
    except Exception as error:
        return after(f'NOT DONE, nothing was changed: {error}.')
    if plan.get('recover'):
        try:
            put_back(bloom, keep=True)
        except Exception as error:
            return after(f'FAILED: {error}. Run rollback again.')
        remove(bloom.at('next'))
        return after('done. What was there before the cut-off is back.')
    try:
        swap(bloom, plan)
        bloom.open()
        if not bloom.well():
            raise Stop('the new version did not open well')
        open(bloom.at('aside/well'), 'w').close()
    except Exception as error:
        try:
            bloom.quit()
            bloom.end()
            put_back(bloom)
            remove(bloom.at('next'))
        except Exception as worse:
            return after(f'FAILED, {error}, and putting back the version of before failed: {worse}. Run rollback.')
        return after(f'FAILED, {error}. The version of before is back.')
    settle(bloom)
    remove(bloom.at('next'))
    result('done. Bloom is open.')


def settle(bloom):
    """The last step of one that went well; a next command does it if the Mac stopped in between."""
    remove(bloom.at('trash'))
    remove(bloom.at('aside.part'))
    if not os.path.exists(bloom.at('aside/well')):
        return
    if os.path.exists(bloom.at('previous')):
        os.rename(bloom.at('previous'), bloom.at('trash'))
    os.rename(bloom.at('aside'), bloom.at('previous'))
    remove(bloom.at('trash'))
    remove(bloom.at('previous/well'))
    kept = os.path.basename(read(bloom.at('previous/info.json'))['data'])
    # What a cut-off left aside can hold threads that are nowhere else; that is for the person to remove.
    for old in sorted(each for each in os.listdir(bloom.at('saved-data')) if not each.endswith('-left'))[:-5]:
        if old != kept:
            remove(bloom.at('saved-data', old))


def swap(bloom, plan):
    aside, saved = bloom.at('aside'), bloom.at('saved-data', datetime.datetime.now().strftime('%Y-%m-%d-%H%M%S'))
    os.makedirs(bloom.at('saved-data'), mode=0o700, exist_ok=True)
    clone(bloom.at('data'), saved)
    remove(bloom.at('aside.part'))
    os.makedirs(bloom.at('aside.part'))
    had = [name for name in ('build.json', bloom.file(), 'code') if os.path.exists(bloom.at(name))]
    write(bloom.at('aside.part/info.json'), {'commit': bloom.record()['commit'], 'data': saved, 'had': had})
    # From here on a cut-off can be put back.
    os.rename(bloom.at('aside.part'), aside)
    for name in had:
        os.rename(bloom.at(name), f'{aside}/{name}')
    for name in ('code', bloom.file(bloom.at('next')), 'build.json'):
        os.rename(bloom.at('next', name), bloom.at(name))
    if plan['data']:
        clone(plan['data'], bloom.at('data.new'))
        remove(bloom.at('data'))
        os.rename(bloom.at('data.new'), bloom.at('data'))
    register(bloom)


def put_back(bloom, keep=False):
    """Undoes swap, from wherever it stopped. When this is cut off too, it can simply run again."""
    aside = bloom.at('aside')
    if not os.path.isdir(aside):
        return
    info = read(f'{aside}/info.json')
    remove(bloom.at('data.new'))
    clone(info['data'], bloom.at('data.new'))
    if keep and os.path.exists(bloom.at('data')):
        os.rename(bloom.at('data'), bloom.at('saved-data', datetime.datetime.now().strftime('%Y-%m-%d-%H%M%S-left')))
    remove(bloom.at('data'))
    os.rename(bloom.at('data.new'), bloom.at('data'))
    for name in ('build.json', f'{bloom.name}.app', f'{bloom.old}.app', 'code'):
        kept = os.path.exists(f'{aside}/{name}')
        # What it had and is not in aside is in its place already.
        if kept or name not in info['had']:
            remove(bloom.at(name))
        if kept:
            os.rename(f'{aside}/{name}', bloom.at(name))
    remove(aside)
    register(bloom)


def register(bloom):
    tool = '/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister'
    out(tool, '-f', bloom.at(bloom.file()))


def status(pair):
    for copy in (pair.bloom, pair.dev):
        made = copy.record()
        say(f'{copy.name}: {out("git", "-C", pair.source, "log", "-1", "--format=%h %s", made["commit"] or "none").stdout.strip() or "not there"}, '
            + ('open' if copy.app() else 'closed') + (f', checks {made["checks"]}' if 'checks' in made else ''))
    if os.path.isdir(pair.bloom.at('aside')) and not os.path.exists(pair.bloom.at('aside/well')):
        say('A promote or rollback runs now, or was cut off. In that last case rollback puts back what was there.')
    last = read(pair.bloom.at('last.json'))
    if last:
        say(f'Last {last["what"]}, {last["at"]}: {last["result"]}')


def setup(pair):
    source, folder = pair.source, f'{REAL}/.local/bin'
    if os.path.realpath(pair.git('rev-parse', '--path-format=absolute', '--git-common-dir')).startswith(os.path.realpath(pair.bloom.root) + '/'):
        raise Stop(f'the history of {source} is inside Bloom, where a promote moves it away. Make {source} a clone of its own.')
    guard = pair.git('rev-parse', '--path-format=absolute', '--git-dir') + '/bloom-hooks'
    os.makedirs(guard, exist_ok=True)
    hooks = {
        'pre-push': 'echo "Nothing is pushed from here. The person puts Bloom online, with a command of their own." >&2\nexit 1\n',
        'pre-commit': 'cd "$(git rev-parse --show-toplevel)" && PATH="$PWD/node_modules/.bin:$PATH" sh .husky/pre-commit\n',
        'commit-msg': 'if grep -qiE "^(co-authored-by|generated (with|by)|.*generated with).*(claude|anthropic)" "$1"; then\n'
                      '  echo "Leave out the lines that credit Claude." >&2\n  exit 1\nfi\n'}
    for name, text in hooks.items():
        with open(f'{guard}/{name}', 'w') as file:
            file.write('#!/bin/sh\n' + text)
        os.chmod(f'{guard}/{name}', 0o755)
    pair.git('config', 'extensions.worktreeConfig', 'true')
    pair.git('config', '--worktree', 'core.hooksPath', guard)
    pair.git('config', '--worktree', 'push.default', 'nothing')
    if pair.bloom.test:
        return
    os.makedirs(folder, exist_ok=True)
    for name in ('dev', 'promote', 'rollback', 'bloom'):
        path = f'{folder}/{name}'
        text = f'#!/bin/sh\n# Made by {source}/blood/mac/bloom.py\nexec /usr/bin/python3 {shlex.quote(source)}/blood/mac/bloom.py {"" if name == "bloom" else name + " "}"$@"\n'
        if os.path.exists(path) and 'bloom.py' not in open(path).read():
            raise Stop(f'{path} is there already and is something else.')
        with open(path, 'w') as file:
            file.write(text)
        os.chmod(path, 0o755)


def take(args, name):
    if name not in args:
        return None
    at = args.index(name)
    if at + 1 >= len(args):
        raise Stop(f'{name} needs a value.')
    value = args[at + 1]
    del args[at:at + 2]
    return value


def main(args):
    if args[:1] == ['copy-code']:
        return copy_code(*args[1:])
    if args[:1] == ['finish']:
        return finish(Copy(*args[1:]))
    folder, yes = take(args, '--pair'), take(args, '--yes')
    data, stays = ('--data' in args and not args.remove('--data')), ('--open' in args and not args.remove('--open'))
    if len(args) != 1 or args[0] not in ('dev', 'promote', 'rollback', 'status', 'setup') or (data and args[0] != 'rollback') or (stays and args[0] != 'dev'):
        say(__doc__)
        return 2
    pair = Pair(folder)
    if args[0] == 'dev':
        return dev(pair, stays)
    if args[0] == 'promote':
        return promote(pair, yes)
    if args[0] == 'rollback':
        return rollback(pair, yes, data)
    return {'status': status, 'setup': setup}[args[0]](pair)


try:
    sys.exit(main(sys.argv[1:]))
except Stop as reason:
    say(f'\nStopped: {reason}')
    sys.exit(1)
except KeyboardInterrupt:
    sys.exit(130)

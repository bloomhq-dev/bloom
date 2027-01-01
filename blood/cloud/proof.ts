// The whole way in one go, hidden: a bot gives parts of a job to workers on "InstaBox", which here is
// a stand-in on this computer with Linux containers as machines. Real: Bloom, its server on the
// machine, SSH, Git. Not real: the provider and the agent, which only does what its message says.
//   blood/cloud/run.sh [--workspace] [--parts 2] [--pictures FOLDER] [--far MS] [--keep] [--break close|line|key]
// --break: Bloom closes halfway (twice), every line goes away while it works, the key is taken back.
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { connect, createServer, type Socket } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { parseArgs } from 'node:util'
import {
  INSTABOX_STAND_IN_KEY,
  startInstaboxStandIn
} from '../../src/main/sandbox-providers/instabox/instabox-stand-in.test-fixture'
import type { CloudView } from '../../src/shared/cloud-machines/cloud-machines'
import { sleep, TestCopy, until } from '../test-copy'
import { bloomUses } from './bloom-uses'
import { containersAsMachines } from './containers'
import { workspaceByHand } from './workspace-by-hand'

const { values } = parseArgs({
  options: {
    parts: { type: 'string', default: '2' },
    pictures: { type: 'string' },
    far: { type: 'string', default: '0' },
    keep: { type: 'boolean', default: false },
    break: { type: 'string', default: '' },
    workspace: { type: 'boolean', default: false }
  }
})
const parts = Number(values.parts)
const far = Number(values.far)
const breaks = values.break
// Long enough to break something in the middle of it.
const jobSeconds = breaks === 'close' || breaks === 'line' ? 20 : 4
const began = Date.now()
const say = (text: string): void =>
  console.log(`${((Date.now() - began) / 1000).toFixed(1).padStart(6)} s  ${text}`)
let failed = 0
const check = (what: string, good: boolean, more = ''): void => {
  failed += good ? 0 : 1
  say(`${good ? 'ok  ' : 'FAIL'} ${what}${good || !more ? '' : `: ${more}`}`)
}

const work = mkdtempSync(path.join(tmpdir(), 'bloom-cloud-proof-'))
const project = path.join(work, 'storefront')
const git = (...args: string[]): string =>
  execFileSync('git', ['-c', 'user.name=Sam', '-c', 'user.email=sam@example.com', ...args], {
    cwd: project,
    encoding: 'utf8'
  }).trim()
mkdirSync(project)
git('init', '-q', '-b', 'main')
writeFileSync(path.join(project, 'README.md'), '# Storefront\n')
writeFileSync(path.join(project, '.gitignore'), '.env\n')
writeFileSync(path.join(project, '.env'), 'SECRET=stays-home\n')
git('add', '-A')
git('commit', '-qm', 'First')
git('remote', 'add', 'origin', 'https://github.com/sam-dev/storefront.git')

const containers = await containersAsMachines(
  path.basename(work).slice(-6).toLowerCase(),
  // All of them together leave this computer a core.
  Math.min(1, 2 / parts)
)
const standIn = await startInstaboxStandIn(containers.world, 'pro')
const door = far > 0 ? await farDoor(standIn.gateway.port, far) : null
standIn.settings.sshPort = door?.port ?? null

const copy = new TestCopy('one', work)
writeFileSync(
  path.join(work, 'one', 'bin', 'give-part'),
  `#!/bin/sh
exec "\${ORCA_CLI_COMMAND:-orca}" orchestration worker-start --repo ${project} --agent claude --task-title "Part $1" --spec "$(printf 'Write part %s.\\nrun: echo %s > part-%s.txt && git add -A && git commit -qm "Part %s"\\nrun: sleep ${jobSeconds}; finish-job\\n' "$1" "$1" "$1" "$1")" --json
`,
  { mode: 0o755 }
)

async function close(): Promise<void> {
  await copy.session.dispose(copy.app ?? undefined).catch(() => undefined)
  door?.stop()
  await standIn.stop()
  await containers.clean()
  if (!values.keep) {
    rmSync(work, { recursive: true, force: true })
  }
}
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => void close().finally(() => process.exit(130)))
}

const view = (): Promise<CloudView> => copy.rpc<CloudView>('cloudMachines.view', {})

async function open(): Promise<void> {
  await copy.open({
    BLOOM_INSTABOX_STAND_IN: standIn.url,
    ...(process.env.ORCA_ORCAD_TEMPLATE_PATH
      ? { ORCA_ORCAD_TEMPLATE_PATH: process.env.ORCA_ORCAD_TEMPLATE_PATH }
      : {})
  })
  // A server has no keychain to ask; on a Mac the test program adds a pretend one.
  await copy.app!.evaluate(({ safeStorage }) => {
    if (process.platform === 'linux') {
      safeStorage.setUsePlainTextEncryption(true)
    }
  })
  await copy.page!.setViewportSize({ width: 1440, height: 940 })
}

const broken = new Set<string>()
/** Breaks what was asked for, once at each moment. */
async function breakAt(now: CloudView): Promise<void> {
  const at = now.jobs.every(({ state }) => state === 'working')
    ? 'working'
    : now.jobs.some(({ step }) => step === 'connect')
      ? 'connecting'
      : null
  if (!at || broken.has(at)) {
    return
  }
  broken.add(at)
  if (breaks === 'close') {
    await copy.shut()
    say(`Bloom closed while ${at}`)
    await sleep(2000)
    await open()
    say('and is open again')
  } else if (breaks === 'line' && at === 'working') {
    for (let times = 0; times < 4; times++) {
      for (const id of standIn.machines.keys()) {
        standIn.gateway.drop(id)
      }
      await sleep(2000)
    }
    say('every line went away four times in eight seconds')
  }
}

async function shoot(name: string): Promise<void> {
  if (!values.pictures) {
    return
  }
  mkdirSync(values.pictures, { recursive: true })
  const page = copy.page!
  for (const theme of ['light', 'dark'] as const) {
    await page.evaluate(async (next) => {
      await window.__store?.getState().updateSettings({ theme: next })
    }, theme)
    await sleep(500)
    const cdp = await page.context().newCDPSession(page)
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' })
    await cdp.detach()
    writeFileSync(path.join(values.pictures, `${name}-${theme}.png`), Buffer.from(data, 'base64'))
  }
}

async function sendToBot(bot: string, text: string): Promise<string> {
  const page = copy.page!
  const { bots } = await until(
    () => copy.rpc<{ bots: { id: string; chatSessionId?: string | null }[] }>('bots.list', {}),
    (answer) => answer.bots.some(({ id, chatSessionId }) => id === bot && chatSessionId)
  )
  const sessionId = bots.find(({ id }) => id === bot)?.chatSessionId ?? ''
  await copy.rpc('bots.chats.open', { bot, chatId: sessionId, focus: true })
  const chat = page.locator('[data-native-chat-root="true"]:visible').first()
  await chat.waitFor({ timeout: 30_000 })
  await chat.getByRole('textbox').click()
  await page.keyboard.insertText(text)
  await chat.getByRole('button', { name: 'Send', exact: true }).click()
  return sessionId
}

const MADE = /^POST machines$/
const states = ({ jobs }: CloudView): string =>
  jobs.map(({ state, step, why }) => [state, step, why].filter(Boolean).join('/')).join(', ')

try {
  await open()
  say('Bloom is open')
  await copy.rpc('repo.add', { path: project })
  await copy.rpc('cloudMachines.connect', { provider: 'instabox', key: INSTABOX_STAND_IN_KEY })
  if (values.workspace) {
    const { repos } = await copy.rpc<{ repos: { id: string }[] }>('repo.list', {})
    await workspaceByHand({
      page: copy.page!,
      repoId: repos[0]!.id,
      machineState: () => workspaceMachine()?.state,
      unsaved: async () => {
        await containers.read(workspaceMachine()!.id, 'echo later > ~/storefront/later.txt')
      },
      say,
      check,
      shoot
    })
    check('a file nobody saved came home first', isRescued('later.txt'))
  } else {
    await jobs()
  }
} catch (error) {
  check('the proof runs to its end', false, String(error))
  await shoot('0-failed').catch(() => undefined)
  console.log(states(await view().catch(() => ({ providers: [], jobs: [], machines: [] }))))
  console.log(copy.launches().slice(-4).join('\n').slice(0, 4000))
} finally {
  await close()
  say(values.keep ? `kept: ${work}` : 'nothing is left behind')
}
process.exit(failed === 0 ? 0 : 1)

function workspaceMachine() {
  return [...standIn.machines.values()].find(({ name }) => !/prepar|base/.test(name))
}

function isRescued(file: string): boolean {
  return git('for-each-ref', '--format=%(refname)', 'refs/bloom/rescued')
    .split('\n')
    .some((ref) => ref && git('ls-tree', '--name-only', ref).includes(file))
}

async function jobs(): Promise<void> {
  const bot = await copy.makeBot('Poppy')
  await copy.rpc('cloudMachines.setWorkersOn', {
    of: { botId: bot },
    on: 'instabox',
    nextOnly: false
  })
  const asked = Array.from({ length: parts }, (_, index) => `run: give-part ${index + 1}`)
  await sendToBot(bot, ['Do this in a sandbox, in parts.', ...asked].join('\n'))

  const waiting = await until(view, ({ jobs }) => jobs.length === parts, 60_000)
  check(`${parts} jobs wait for the person's yes`, waiting.jobs.length === parts, states(waiting))
  await sleep(1500)
  check('no machine before that', standIn.machines.size === 0 && standIn.snapshots.size === 0)
  await shoot('1-asks')
  if (waiting.jobs.length === 0) {
    throw new Error(`The bot started nothing: ${copy.launches().slice(-3).join('\n')}`)
  }
  const repoId = waiting.jobs[0]!.repoId
  await copy.rpc('cloudMachines.agree', { provider: 'instabox', repoId, envFiles: false })
  const agreedAt = Date.now()
  const uses = bloomUses(copy.app!.process().pid!)
  const since = (): string => `${((Date.now() - agreedAt) / 1000).toFixed(0)} s after the yes`

  let before = ''
  let workingAt = 0
  const seen = new Set<string>()
  const ended = await until(
    async () => {
      const now = await view()
      const line = states(now)
      if (line !== before) {
        before = line
        say(line)
      }
      for (const state of ['working', 'done']) {
        const all = now.jobs.every((job) => job.state === state || job.state === 'done')
        if (all && !seen.has(state)) {
          seen.add(state)
          workingAt ||= Date.now()
          say(`all ${state}, ${since()}; ${standIn.gateway.lines.open()} SSH lines open`)
          say(`Bloom here: ${uses()}`)
          await shoot(`2-${state}`)
        }
      }
      await breakAt(now)
      return now
    },
    ({ jobs }) => jobs.every(({ state, home }) => (state === 'done' && home) || state === 'failed'),
    120_000 + parts * 15_000
  )
  for (const job of ended.jobs.filter(({ state, home }) => state !== 'done' || !home)) {
    say(`${job.title} did not end: ${states({ ...ended, jobs: [job] })}`)
    if (job.machineId) {
      console.log(
        await containers
          .read(
            job.machineId,
            'cd; ls; cut -c1-700 agent.jsonl | tail -4; tail -c 3500 agent-inputs.jsonl'
          )
          .catch(String)
      )
    }
  }
  check(
    'every part is done and home',
    ended.jobs.every(({ home }) => home?.commits === 1),
    states(ended)
  )
  const branches = git('for-each-ref', '--format=%(refname:short)', 'refs/heads/cloud').split('\n')
  check(
    'each as a branch of its own with its own file',
    branches.length === parts &&
      ended.jobs.every(({ branch, title }) =>
        git('ls-tree', '--name-only', branch).includes(`part-${title.split(' ')[1]}.txt`)
      ),
    branches.join(' ')
  )
  const [first] = ended.jobs
  const inside = await containers.read(
    first!.machineId!,
    'ls -a ~/storefront; cat ~/.orca-server-log 2>/dev/null || true'
  )
  check('the .env file stayed home', !/^\.env$/m.test(inside), inside)
  check(
    'one machine for each, whatever broke',
    standIn.machines.size === parts &&
      standIn.calls.filter((call) => MADE.test(call)).length === parts + 1,
    standIn.calls.filter((call) => MADE.test(call)).join(', ')
  )

  if (breaks === 'key') {
    standIn.settings.keyWorks = false
    const without = await until(view, ({ providers }) => providers[0]?.trouble != null, 40_000)
    check('the key taken back: Bloom says it', without.providers[0]?.trouble?.kind === 'key')
    check('and keeps every job in the list', without.jobs.length === parts)
    const refusal = await copy
      .rpc('cloudMachines.remove', { jobId: first!.id })
      .then(() => 'deleted', String)
    check('and deletes nothing it cannot check', standIn.machines.size === parts, refusal)
    say(`its words: ${refusal.replace(/.*"message":"([^"]*).*/s, '$1')}`)
    await shoot('3-key')
    standIn.settings.keyWorks = true
  }

  await copy.rpc('cloudMachines.sleep', { jobId: first!.id })
  check('one sleeps', standIn.machines.get(first!.machineId!)?.state === 'suspended')
  await copy.rpc('cloudMachines.wake', { jobId: first!.id })
  check('and wakes', standIn.machines.get(first!.machineId!)?.state === 'running')
  await containers.read(first!.machineId!, 'echo later > ~/storefront/later.txt')
  for (const { id } of ended.jobs) {
    await copy.rpc('cloudMachines.remove', { jobId: id })
  }
  check('deleted, and no container is left', (await containers.left()) === 0)
  check('a file nobody saved came home first', isRescued('later.txt'))
  say(`${standIn.gateway.lines.opened} SSH lines opened in all`)
}

/** The same gateway, as if it stood `ms` away in each direction. */
async function farDoor(port: number, ms: number) {
  const later = (from: Socket, to: Socket): void => {
    from.on('data', (data) => setTimeout(() => to.writable && to.write(data), ms))
    from.on('close', () => setTimeout(() => to.destroy(), ms))
    from.on('error', () => to.destroy())
  }
  const server = createServer((near) => {
    const there = connect(port, '127.0.0.1')
    later(near, there)
    later(there, near)
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  return {
    port: address && typeof address === 'object' ? address.port : 0,
    stop: () => void server.close()
  }
}

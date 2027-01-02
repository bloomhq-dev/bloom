// The whole way in one go, hidden: a bot gives parts of a job to workers on "InstaBox", which here is
// a stand-in on this computer with Linux containers as machines. Real: Bloom, its server on the
// machine, SSH, Git. Not real: the provider and the agent, which only does what its message says.
//   blood/cloud/run.sh [--workspace] [--refused] [--parts 2] [--pictures FOLDER] [--far MS] [--keep] [--break close|line|key]
// --serve: only the stand-in, to try real.ts against. --break: Bloom closes halfway (twice), every line goes away while it works, the key is taken back.
import { readFileSync, rmSync } from 'node:fs'
import { connect, createServer, type Socket } from 'node:net'
import path from 'node:path'
import { parseArgs } from 'node:util'
import {
  INSTABOX_STAND_IN_KEY,
  startInstaboxStandIn
} from '../../src/main/sandbox-providers/instabox/instabox-stand-in.test-fixture'
import type { CloudView } from '../../src/shared/cloud-machines/cloud-machines'
import { sleep, until } from '../test-copy'
import { bloomUses } from './bloom-uses'
import { containersAsMachines } from './containers'
import { makeStage } from './stage'
import { workspaceByHand } from './workspace-by-hand'

const { values } = parseArgs({
  options: {
    parts: { type: 'string', default: '2' },
    pictures: { type: 'string' },
    far: { type: 'string', default: '0' },
    keep: { type: 'boolean', default: false },
    break: { type: 'string', default: '' },
    workspace: { type: 'boolean', default: false },
    serve: { type: 'boolean', default: false },
    refused: { type: 'boolean', default: false }
  }
})
const parts = Number(values.parts)
const far = Number(values.far)
const breaks = values.break
// Long enough to break something in the middle of it.
const jobSeconds = breaks === 'close' || breaks === 'line' || values.pictures ? 20 : 4
const stage = makeStage(values.pictures, () => ({ BLOOM_INSTABOX_STAND_IN: standIn.url }))
const { work, project, git, copy, say, check, failed, open, shoot, isRescued } = stage
const containers = await containersAsMachines(
  path.basename(work).slice(-6).toLowerCase(),
  // All of them together leave this computer a core.
  Math.min(1, 2 / parts)
)
const standIn = await startInstaboxStandIn(containers.world, 'pro')
const door = far > 0 ? await farDoor(standIn.gateway.port, far) : null
standIn.settings.sshPort = door?.port ?? null

if (values.refused) {
  standIn.settings.secretNames.push('CLAUDE_CODE_OAUTH_TOKEN')
}
stage.canGiveParts(
  jobSeconds,
  values.refused
    ? 'refused: Failed to authenticate. API Error: 401 Invalid bearer token'
    : undefined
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

if (values.serve) {
  // For real.ts, which then finds this stand-in at the address of InstaBox.
  console.log(`BLOOM_INSTABOX_STAND_IN=${standIn.url} INSTABOX_API_KEY=${INSTABOX_STAND_IN_KEY}`)
  await new Promise(() => undefined)
}

const view = (): Promise<CloudView> => copy.rpc<CloudView>('cloudMachines.view', {})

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

const MADE = /^POST machines$/
const states = ({ jobs }: CloudView): string =>
  jobs.map(({ state, step, why }) => [state, step, why].filter(Boolean).join('/')).join(', ')

try {
  await open()
  say('Bloom is open')
  await copy.rpc('repo.add', { path: project })
  await stage.connect(INSTABOX_STAND_IN_KEY)
  if (values.workspace) {
    const { repos } = await copy.rpc<{ repos: { id: string }[] }>('repo.list', {})
    await workspaceByHand({
      stage,
      repoId: repos[0]!.id,
      machineState: async () => workspaceMachine()?.state,
      onMachine: (command) => containers.read(workspaceMachine()!.id, command),
      patienceMs: 90_000
    })
    check('a file nobody saved came home first', isRescued('later.txt'))
  } else if (values.refused) {
    await refusedToken()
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
process.exit(failed() === 0 ? 0 : 1)

function workspaceMachine() {
  return [...standIn.machines.values()].find(({ name }) => !/prepar|base/.test(name))
}

/** Claude on a real machine refuses the token: Bloom learns it from the machine, and the chat that asked hears it. */
async function refusedToken(): Promise<void> {
  const bot = await copy.makeBot('Poppy')
  await copy.rpc('cloudMachines.setWorkersOn', {
    of: { botId: bot },
    on: 'instabox',
    nextOnly: false
  })
  await stage.sendToBot(bot, 'Do this in a sandbox.\nrun: give-part 1')
  const [job] = (await until(view, ({ jobs }) => jobs.length === 1, 60_000)).jobs
  const isSaid = ({ providers }: CloudView): boolean =>
    providers.some(({ account }) => account?.claudeRefused)
  check('a token that is there: nothing is said against it', !isSaid(await view()))
  await copy.rpc('cloudMachines.agree', {
    provider: 'instabox',
    repoId: job!.repoId,
    envFiles: false
  })
  let before = ''
  const after = await until(
    async () => {
      const now = await view()
      if (states(now) !== before) {
        before = states(now)
        say(before)
      }
      return now
    },
    isSaid,
    110_000
  )
  check('the machine says that Claude refused it, and Bloom knows', isSaid(after))
  const inputs = copy.log.replace(/\.jsonl$/, '-inputs.jsonl')
  const heard = await until(
    () => readFileSync(inputs, 'utf8'),
    (text) => text.includes('Claude could not sign in on InstaBox'),
    30_000
  )
  check(
    'the chat that asked hears it, with the way to Replace',
    heard.includes('Claude could not sign in on InstaBox') &&
      heard.includes('bot connectors --offer instabox')
  )
  await showList('refused')
  await copy.rpc('cloudMachines.remove', { jobId: job!.id })
  check('no container is left', (await containers.left()) === 0)
}

async function jobs(): Promise<void> {
  const bot = await copy.makeBot('Poppy')
  await copy.rpc('cloudMachines.setWorkersOn', {
    of: { botId: bot },
    on: 'instabox',
    nextOnly: false
  })
  const asked = Array.from({ length: parts }, (_, index) => `run: give-part ${index + 1}`)
  await stage.sendToBot(bot, ['Do this in a sandbox, in parts.', ...asked].join('\n'))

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
          if (state === 'working' && values.pictures) {
            await showWorkers()
          }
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
  if (values.pictures) {
    await showList('3-one-asleep')
  }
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

/** What the person can open while two work: where workers run, and what runs. */
async function showWorkers(): Promise<void> {
  const page = copy.page!
  await page.getByRole('button', { name: /^Workers run on/ }).click()
  await shoot('2-workers-run-on')
  await page.keyboard.press('Escape')
  await showList('2-what-runs')
}

async function showList(name: string): Promise<void> {
  const page = copy.page!
  await page.getByText('CPU', { exact: true }).last().click()
  await page.getByRole('tab', { name: /cloud/i }).click()
  await page.locator('[data-cloud-row]').first().waitFor({ timeout: 20_000 })
  await sleep(1000)
  await shoot(name)
  await page.keyboard.press('Escape')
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

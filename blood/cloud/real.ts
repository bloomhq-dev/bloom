// The same workspace by hand as in proof.ts, but on one real machine at InstaBox, for a person to run with
// their own key: start it with blood/cloud/real.sh. Whatever happens, it ends by asking InstaBox itself what
// of this test is still there, and deletes that.
import { readFileSync, rmSync } from 'node:fs'
import path from 'node:path'
import { createInstaboxProvider } from '../../src/main/sandbox-providers/instabox/instabox-provider'
import { LABEL_OWNER, LABEL_ROLE } from '../../src/main/sandbox-providers/sandbox-machine-names'
import type { SandboxMachine } from '../../src/main/sandbox-providers/sandbox-provider'
import { sleep } from '../test-copy'
import { makeStage } from './stage'
import { workspaceByHand } from './workspace-by-hand'

const TIME_LIMIT_MS = 15 * 60_000
const key = process.env.INSTABOX_API_KEY?.trim() ?? ''
// Programs that this starts have no use for it.
delete process.env.INSTABOX_API_KEY
const standIn = process.env.BLOOM_INSTABOX_STAND_IN
const provider = createInstaboxProvider(key, { baseUrl: standIn })
const stage = makeStage(process.env.PICTURES, () =>
  standIn ? { BLOOM_INSTABOX_STAND_IN: standIn } : {}
)
const { copy, say, check, work } = stage
const clean = (text: string): string => text.replace(/ib(k|ssh|oa|or|sec)_[A-Za-z0-9_-]+/g, '(key)')

const names = new Set<string>()
const ids = new Set<string>()

/** What marks everything that this Bloom makes there; null while it made nothing. */
function installId(): string | null {
  try {
    const file = path.join(copy.session.userDataDir, 'sandbox-bases.json')
    return (JSON.parse(readFileSync(file, 'utf8')) as { installId: string }).installId
  } catch {
    return null
  }
}

async function ours(purpose?: 'workspace'): Promise<SandboxMachine[]> {
  const owner = installId()
  if (!owner) {
    return []
  }
  const labels = { [LABEL_OWNER]: owner, ...(purpose ? { [LABEL_ROLE]: purpose } : {}) }
  const machines = await provider.list(labels)
  for (const { id, name } of machines) {
    ids.add(id)
    names.add(name)
  }
  return machines
}

/** The snapshot has its name from the machine that prepared the project. */
async function snapshots() {
  const found = await Promise.all(
    [...names].map((name) => provider.findBase(`bloom-${name.slice(-12)}`))
  )
  return found.filter((base) => base !== null)
}

async function cleanUp(): Promise<string> {
  let trouble = ''
  for (let round = 0; round < 5; round++) {
    try {
      const machines = await ours()
      for (const { id } of machines) {
        await provider.remove(id)
      }
      const bases = await snapshots()
      for (const base of bases) {
        await provider.removeBase(base)
      }
      // Only a round that finds nothing proves it.
      if (machines.length + bases.length === 0) {
        return ''
      }
    } catch (error) {
      trouble = clean(String(error))
    }
    await sleep(2000)
  }
  return `${trouble} Look at https://dashboard.instabox.sh/machines for names that begin with bloom-.`
}

async function wholeTest(): Promise<void> {
  const room = await provider.room?.()
  if (room?.maxMachines && room.machines >= room.maxMachines) {
    throw new Error(
      `The plan holds ${room.maxMachines} machine, asleep ones too, and it is taken. Nothing was made.`
    )
  }
  say(`InstaBox answers; the plan is ${room?.plan ?? 'unknown'}`)
  const secrets = await provider.secretNames?.().catch(() => null)
  say(
    secrets
      ? `The token of Claude is ${secrets.includes('CLAUDE_CODE_OAUTH_TOKEN') ? '' : 'not '}kept there`
      : 'This key may not see whether the token of Claude is kept there'
  )
  await stage.open()
  await copy.rpc('repo.add', { path: stage.project })
  await copy.rpc('cloudMachines.connect', { provider: 'instabox', key })
  const { repos } = await copy.rpc<{ repos: { id: string }[] }>('repo.list', {})
  const onMachine = async (command: string): Promise<string> => {
    const [machine] = await ours('workspace')
    const { stdout } = await provider.run(machine!.id, command, 60_000)
    return stdout.trim()
  }
  await workspaceByHand({
    stage,
    repoId: repos[0]!.id,
    machineState: async () => {
      // All of them, so that the one that prepares is known too.
      await ours()
      return (await ours('workspace'))[0]?.state
    },
    onMachine,
    patienceMs: 5 * 60_000
  })
  check('a file nobody saved came home first', stage.isRescued('later.txt'))
}

const stopped = new Promise<never>((_resolve, reject) => {
  const stop = (why: string) => () => reject(new Error(why))
  setTimeout(stop('The time limit of 15 minutes was reached.'), TIME_LIMIT_MS).unref()
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) {
    process.on(signal, stop('You stopped the test.'))
  }
})
await Promise.race([wholeTest(), stopped]).catch((error: unknown) =>
  check('the test runs to its end', false, clean(String(error)).slice(0, 600))
)
// Closed first: what is not running can make nothing new after the look.
await copy.session.dispose(copy.app ?? undefined).catch(() => undefined)
say('Cleaning up; please leave this window open')
const left = await cleanUp()
const spend = await provider.spend?.(new Date(Date.now() - TIME_LIMIT_MS)).catch(() => null)
if (spend) {
  const sum = [...spend.byMachine].reduce((all, [id, cost]) => all + (ids.has(id) ? cost : 0), 0)
  say(`InstaBox counts $${sum.toFixed(4)} for this so far; its count runs behind`)
}
rmSync(work, { recursive: true, force: true })
check('nothing is left at InstaBox', left === '', left)
await provider.close?.().catch(() => undefined)
console.log(stage.failed() === 0 ? '\nAll good.' : '\nNot all good; the lines with FAIL say what.')
process.exit(stage.failed() === 0 ? 0 : 1)

// Where workers run, with machines at a stand-in of InstaBox (Linux containers on this computer):
// asked, being started, working, and one that cannot be made.
//   blood/where-it-runs/run.sh cloud [PICTURES]
import { rmSync } from 'node:fs'
import path from 'node:path'
import {
  INSTABOX_STAND_IN_KEY,
  startInstaboxStandIn
} from '../../src/main/sandbox-providers/instabox/instabox-stand-in.test-fixture'
import type { CloudView } from '../../src/shared/cloud-machines/cloud-machines'
import { sleep, until } from '../test-copy'
import { containersAsMachines } from '../cloud/containers'
import { makeStage } from '../cloud/stage'

const pictures = process.argv[2]
const stage = makeStage(
  pictures,
  () => ({ BLOOM_INSTABOX_STAND_IN: standIn.url, LANG: 'en_US.UTF-8', LC_ALL: 'en_US.UTF-8' }),
  ['--lang=en-US']
)
const { work, project, copy, say, check, failed, open, shoot } = stage
const containers = await containersAsMachines(path.basename(work).slice(-6).toLowerCase(), 1)
const standIn = await startInstaboxStandIn(containers.world, 'pro')
stage.canGiveParts(600)

const page = () => copy.page!
const chip = () => page().locator('[data-worker-dock-pill]:visible').first()
const strip = () =>
  page()
    .locator('[data-native-chat-background-tasks="true"]')
    .filter({ has: page().locator('[data-worker-dock-pill]:visible') })
    .first()
const stripText = async (): Promise<string> =>
  (await chip().count()) ? (await chip().innerText()).replace(/\s+/g, ' ').trim() : ''
const view = (): Promise<CloudView> => copy.rpc<CloudView>('cloudMachines.view', {})
const states = ({ jobs }: CloudView): string =>
  jobs.map(({ state, step, why }) => [state, step, why].filter(Boolean).join('/')).join(', ')

async function list(picture: string): Promise<string> {
  await chip().click()
  await sleep(900)
  const text = (await strip().innerText()).replace(/\s+/g, ' ').trim()
  await shoot(picture)
  await page().keyboard.press('Escape')
  await sleep(500)
  return text
}

async function run(): Promise<void> {
  await open()
  await copy.rpc('repo.add', { path: project })
  await stage.connect(INSTABOX_STAND_IN_KEY)
  const bot = await copy.makeBot('Poppy')
  await copy.rpc('cloudMachines.setWorkersOn', {
    of: { botId: bot },
    on: 'instabox',
    nextOnly: false
  })
  await stage.sendToBot(bot, 'Do this in parts.\nrun: give-part 1\nrun: give-part 2')
  const asked = await until(view, ({ jobs }) => jobs.length === 2, 60_000)
  await sleep(2500)
  say(`7 asked | ${states(asked)} | strip: ${await stripText()}`)
  await shoot('7-cloud-asks')

  standIn.settings.startMs = 12_000
  await copy.rpc('cloudMachines.agree', {
    provider: 'instabox',
    repoId: asked.jobs[0]!.repoId,
    envFiles: false
  })
  await until(stripText, (text) => text.includes('InstaBox'), 60_000)
  await sleep(1500)
  say(`8 starting | ${states(await view())} | strip: ${await stripText()}`)
  await shoot('8-cloud-starting')
  const starting = await list('8-cloud-starting-list')
  say(`list: ${starting}`)
  check(
    'a machine being started is said, with its provider',
    starting.includes('InstaBox') && /Starting|Getting|Connecting|Bringing/.test(starting),
    starting
  )

  await until(view, ({ jobs }) => jobs.every(({ state }) => state === 'working'), 180_000)
  await until(stripText, (text) => /2 running/.test(text) && !text.includes('Starting'), 30_000)
  await sleep(2500)
  say(`9 working | strip: ${await stripText()}`)
  await shoot('9-cloud-working')
  const working = await list('9-cloud-working-list')
  say(`list: ${working}`)
  check('two machines of one provider are one name', /InstaBox/.test(await stripText()))

  // Every further machine fails to start.
  const breaking = setInterval(() => (standIn.settings.failNextStart = true), 200)
  const other = await copy.makeBot('Sorrel')
  await copy.rpc('cloudMachines.setWorkersOn', {
    of: { botId: other },
    on: 'instabox',
    nextOnly: false
  })
  await stage.sendToBot(other, 'Do this in parts.\nrun: give-part 3')
  const after = await until(view, ({ jobs }) => jobs.some((job) => job.state === 'failed'), 150_000)
  clearInterval(breaking)
  await until(stripText, (text) => /failed/.test(text), 30_000)
  await sleep(1500)
  say(`10 failed | ${states(after)} | strip: ${await stripText()}`)
  await shoot('10-cloud-failed')
  const broken = await list('10-cloud-failed-list')
  say(`list: ${broken}`)
  check('a machine that cannot be made is said, with why', broken.includes('Did not start'), broken)

  for (const { id } of (await view()).jobs) {
    await copy.rpc('cloudMachines.remove', { jobId: id }).catch(() => undefined)
  }
}

try {
  await run()
} catch (error) {
  check('the proof runs to its end', false, String(error))
  await shoot('0-failed').catch(() => undefined)
  say(await stripText().catch(() => ''))
  say(states(await view().catch(() => ({ providers: [], jobs: [], machines: [] }))))
} finally {
  await copy.session.dispose(copy.app ?? undefined).catch(() => undefined)
  await standIn.stop()
  await containers.clean()
  rmSync(work, { recursive: true, force: true })
  say('nothing is left behind')
}
process.exit(failed() === 0 ? 0 : 1)

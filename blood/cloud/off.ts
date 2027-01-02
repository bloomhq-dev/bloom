// Without a key nothing of the cloud machines runs, asks, shows or costs anything, and a bot's worker runs
// here as before. Then a key is connected in Settings as a person does it, and taken away again.
//   blood/cloud/run.sh off [PICTURES]
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import {
  INSTABOX_STAND_IN_KEY,
  startInstaboxStandIn
} from '../../src/main/sandbox-providers/instabox/instabox-stand-in.test-fixture'
import { sleep, until } from '../test-copy'
import { makeStage } from './stage'

const never = (): never => {
  throw new Error('A machine was asked for.')
}
const standIn = await startInstaboxStandIn(
  { create: never, home: never, command: never, remove: never } as never,
  'free'
)
const stage = makeStage(process.argv[2], () => ({ BLOOM_INSTABOX_STAND_IN: standIn.url }))
const { copy, say, check, shoot, git, work } = stage
const settingsDir = copy.session.userDataDir
const ours = /cloud-machines|sandbox/
const traces = (): string[] =>
  [settingsDir, path.join(settingsDir, 'home', '.orca')]
    .filter((folder) => existsSync(folder))
    .flatMap((folder) => readdirSync(folder))
    .filter((name) => ours.test(name))

stage.canGiveParts(1)
git('config', 'user.name', 'Sam')
git('config', 'user.email', 'sam@example.com')
// The worker on this computer reports as the one on a machine does.
const inputs = copy.log.replace(/\.jsonl$/, '-inputs.jsonl')
writeFileSync(
  path.join(work, 'one', 'bin', 'finish-job'),
  `#!/bin/sh\nexec env AGENT_INPUTS='${inputs}' '${process.execPath}' '${path.resolve('blood/cloud/machine/finish.cjs')}'\n`,
  { mode: 0o755 }
)

const shown = (): Promise<string[]> =>
  copy.page!.evaluate(() =>
    (document.body.innerText.match(/InstaBox|boxd|Workers (run )?(on|here)\b/gi) ?? []).slice(0, 5)
  )
async function showsNothing(where: string): Promise<void> {
  await sleep(700)
  const words = await shown()
  check(`${where}: nothing of it shows`, words.length === 0, words.join(', '))
}

async function look(): Promise<void> {
  const page = copy.page!
  await page.evaluate((initialRepoId) => {
    window.__store
      ?.getState()
      .openModal('new-workspace-composer', { initialRepoId, startsWorkspace: true })
  }, repoId)
  await sleep(1500)
  const where = page.getByRole('combobox', { name: 'Run on', exact: true })
  check('a new workspace has no choice where to run', (await where.count()) === 0)
  await showsNothing('New workspace')
  await shoot('off-new-workspace')
  await page.keyboard.press('Escape')
  await page.getByText('CPU', { exact: true }).last().click()
  await page.getByRole('tab', { name: 'Terminals' }).waitFor()
  check(
    'the computers have no tab for it',
    (await page.getByRole('tab', { name: /cloud/i }).count()) === 0
  )
  await showsNothing('Computers')
  await shoot('off-computers')
  await page.keyboard.press('Escape')
}

let repoId = ''
try {
  await stage.open()
  say('Bloom is open')
  await copy.rpc('repo.add', { path: stage.project })
  repoId = (await copy.rpc<{ repos: { id: string }[] }>('repo.list', {})).repos[0]!.id
  await look()

  const bot = await copy.makeBot('Poppy')
  await stage.sendToBot(
    bot,
    `Do this.\nrun: give-part 1 --worktree new-top-level > ${work}/asked.txt 2>&1`
  )
  const branches = (): string[] =>
    git('for-each-ref', '--format=%(refname:short)', 'refs/heads').split('\n')
  const written = await until(
    async () =>
      branches().some((branch) => git('ls-tree', '--name-only', branch).includes('part-1.txt')),
    Boolean,
    60_000
  )
  check(
    "the bot's worker wrote its part on this computer",
    written,
    readFileSync(path.join(work, 'asked.txt'), 'utf8').slice(0, 2000)
  )
  await showsNothing('The chat')
  await shoot('off-chat')

  // Named on purpose, it is refused before anything is made or changed.
  const before = branches().length
  await stage.sendToBot(
    bot,
    `And this.\nrun: give-part 2 --on instabox --worktree new-top-level > ${work}/asked.txt 2>&1`
  )
  await sleep(6000)
  const refusal = readFileSync(path.join(work, 'asked.txt'), 'utf8')
  check(
    'asked for InstaBox by name: refused with words, no branch',
    branches().length === before && refusal.includes('InstaBox is not connected'),
    refusal.slice(0, 600)
  )

  await copy.shut()
  await stage.open()
  say('closed and open again')
  await sleep(5000)
  check('InstaBox was never asked anything', standIn.calls.length === 0, standIn.calls.join(', '))
  check('no file of it was made', traces().length === 0, traces().join(', '))

  const page = copy.page!
  await stage.openPlaceToConnect()
  await shoot('1-connect')
  check('looking at the place to connect asks nothing', standIn.calls.length === 0)
  const box = stage.instabox()
  await stage.giveKey(`ibk_${'b'.repeat(52)}`)
  await box.getByRole('alert').waitFor({ timeout: 10_000 })
  say(`a wrong key: ${await box.getByRole('alert').innerText()}`)
  check('a wrong key is not kept', !traces().some((name) => name.endsWith('-key.enc')))
  await stage.giveKey(INSTABOX_STAND_IN_KEY)
  await page.getByText('Connected', { exact: true }).waitFor({ timeout: 15_000 })
  await page.getByRole('button', { name: 'Set up' }).click()
  await shoot('2-connected')
  const text = await page.evaluate(() => document.documentElement.outerHTML)
  check('the key is nowhere on the page', !text.includes(INSTABOX_STAND_IN_KEY))
  standIn.settings.secretNames.push('CLAUDE_CODE_OAUTH_TOKEN')
  await page.getByText('InstaBox has a token of Claude').waitFor({ timeout: 90_000 })
  await shoot('3-claude')
  check('Bloom saw the name of the token by itself', true)
  await page.getByRole('button', { name: 'More about InstaBox' }).click()
  await page.getByRole('menuitem', { name: 'Take the key away' }).click()
  await page.getByRole('button', { name: 'Take away', exact: true }).click()
  await box.getByLabel('Your key').waitFor({ timeout: 15_000 })
  check('taken away: the key is gone here', !traces().some((name) => name.endsWith('-key.enc')))
  const asked = standIn.calls.length
  await sleep(10_000)
  check('and nothing is asked any more', standIn.calls.length === asked)
} catch (error) {
  check('the proof runs to its end', false, String(error))
  await shoot('0-failed').catch(() => undefined)
} finally {
  await copy.session.dispose(copy.app ?? undefined).catch(() => undefined)
  await standIn.stop()
  rmSync(work, { recursive: true, force: true })
}
process.exit(stage.failed() === 0 ? 0 : 1)

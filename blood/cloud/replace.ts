// A token that is at InstaBox already is replaced: in a bot's chat, where the card is asked for twice, and in Settings.
// Nothing real runs: `claude` and `npx` are stand-ins, and no name of the web is found.
//   blood/cloud/run.sh replace [PICTURES]
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import {
  INSTABOX_STAND_IN_KEY,
  startInstaboxStandIn
} from '../../src/main/sandbox-providers/instabox/instabox-stand-in.test-fixture'
import { sleep, until } from '../test-copy'
import { ownPrograms } from './own-programs'
import { makeStage } from './stage'

const TOKEN = `sk-ant-oat01-${'MadeUpToken'.repeat(8)}_1234AA`
const never = (): never => {
  throw new Error('A machine was asked for.')
}
const standIn = await startInstaboxStandIn(
  { create: never, home: never, command: never, remove: never } as never,
  'pro'
)
standIn.settings.secretNames.push('CLAUDE_CODE_OAUTH_TOKEN')
let work = ''
const stage = makeStage(
  process.argv[2],
  () => ({ BLOOM_INSTABOX_STAND_IN: standIn.url, SHELL: path.join(work, 'steps', 'bash') }),
  ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1 , EXCLUDE localhost']
)
const { copy, check, shoot } = stage
work = stage.work
const { at, ran } = ownPrograms(path.join(work, 'steps'), TOKEN)
const said = (name: string): string => {
  const file = path.join(work, name)
  return existsSync(file) ? readFileSync(file, 'utf8') : ''
}

const settingsFile = path.join(copy.session.userDataDir, 'cloud-machines.json')
type Kept = { providers: { instabox: { claudeSignIn?: { at: number; failed: boolean } } } }
const kept = (): Kept => {
  const now: Kept = JSON.parse(readFileSync(settingsFile, 'utf8'))
  return now
}

const button = (name: string) => copy.page!.getByRole('button', { name, exact: true })
const make = () => button('Run claude setup-token')
const keep = () =>
  button('Run npx instabox@latest secrets set CLAUDE_CODE_OAUTH_TOKEN --ai anthropic')
const terminal = () => copy.page!.getByRole('region', { name: 'Terminal', exact: true })
const ticks = (): Promise<number> => copy.page!.getByRole('listitem').getByLabel('Done').count()
const cards = () => copy.page!.getByRole('group', { name: 'InstaBox', exact: true })
const shows = async (text: string): Promise<string> =>
  until(
    () => copy.page!.evaluate(() => document.querySelector('.xterm-rows')?.textContent ?? ''),
    (rows) => rows.includes(text)
  )

/** The first and the third step, typed as a person does. */
async function giveAnother(): Promise<void> {
  await make().click()
  await shows('Paste the code')
  await terminal().click()
  await copy.page!.keyboard.press('Enter')
  await until(ticks, (many) => many === 1)
}
async function typeIt(): Promise<void> {
  await keep().click()
  await shows('Value for')
  await terminal().click()
  await copy.page!.keyboard.insertText(TOKEN)
  await sleep(300)
}

try {
  await stage.open()
  await stage.connect(INSTABOX_STAND_IN_KEY)
  const bot = await copy.makeBot('Poppy')
  const ask = (file: string): Promise<string> =>
    stage.sendToBot(
      bot,
      `Show it.\nrun: \${ORCA_CLI_COMMAND:-orca} bot connectors --offer instabox > ${work}/${file} 2>&1; \${ORCA_CLI_COMMAND:-orca} bot connectors > ${work}/list-${file} 2>&1`
    )
  await ask('first.txt')
  await until(
    () => cards().count(),
    (many) => many === 1,
    40_000
  )
  check('connected, and the card is there', (await cards().count()) === 1, said('first.txt'))
  await until(() => said('list-first.txt'), Boolean)
  await sleep(1_500)
  await ask('second.txt')
  const many = await until(
    () => cards().count(),
    (count) => count === 2,
    40_000
  )
  check('asked again in the same chat, it is there again', many === 2, String(many))
  await until(
    () => said('list-second.txt'),
    (text) => text.includes('InstaBox')
  )
  check(
    'the bot hears that its owner sees the card, with Replace',
    /already connected\..*now sees its card in this chat, with Replace/.test(said('second.txt')),
    said('second.txt')
  )
  check(
    'and its list says how to show it',
    /Connected\..*--offer instabox. shows your owner its card/.test(said('list-second.txt')),
    said('list-second.txt')
  )
  check(
    'nothing says that Claude signs in by itself',
    (await copy.page!.getByText('signs in by itself').count()) === 0 &&
      (await cards().last().getByText('not whether it works').isVisible())
  )
  await shoot('1-asked-twice')

  // ---- a machine said that Claude refused it; see claude-sign-ins.test.ts and `run.sh --refused`
  await copy.shut()
  const before = kept()
  before.providers.instabox.claudeSignIn = { at: Date.now(), failed: true }
  writeFileSync(settingsFile, JSON.stringify(before))
  await stage.open()
  await ask('third.txt')
  await cards()
    .last()
    .getByText('Claude could not sign in on a machine')
    .waitFor({ timeout: 40_000 })
  await until(() => said('third.txt'), Boolean)
  check(
    'a refused token: the card says so, and the bot hears it',
    said('third.txt').includes('Claude refused the token that is there'),
    said('third.txt')
  )
  await shoot('2-refused')

  // ---- in the chat
  const card = cards().last()
  await card.getByRole('button', { name: 'Replace', exact: true }).click()
  await make().waitFor()
  check('Replace opens the three steps, and nothing runs', ran().length === 0)
  await giveAnother()
  check(
    'InstaBox says that a token is there, and the steps stay',
    (await terminal().count()) === 1 && (await keep().count()) === 1
  )
  await shoot('3-replacing')
  writeFileSync(at('refuse-keep'), '')
  await keep().click()
  await terminal().getByText('That did not work.').waitFor({ timeout: 20_000 })
  await sleep(5_000)
  check(
    'the third command failed: all stays, and so does the warning',
    (await terminal().count()) === 1 &&
      (await card.getByText('Claude could not sign in').isVisible()) &&
      kept().providers.instabox.claudeSignIn?.failed === true
  )
  await shoot('4-third-failed')
  rmSync(at('refuse-keep'))
  await typeIt()
  check('while it runs nothing closes', (await terminal().count()) === 1)
  await copy.page!.keyboard.press('Enter')
  await terminal().waitFor({ state: 'detached', timeout: 10_000 })
  await card.getByText('It has the new one.').waitFor({ timeout: 10_000 })
  check(
    'it ended well: terminal and steps close, and the warning goes',
    (await keep().count()) === 0 &&
      (await copy.page!.getByText('Claude could not sign in').count()) === 0 &&
      kept().providers.instabox.claudeSignIn?.failed === false
  )
  await shoot('5-replaced')

  // ---- in Settings
  await copy.page!.evaluate(() => {
    const store = window.__store?.getState()
    store?.openSettingsTarget({ pane: 'cloud-machines', repoId: null })
    store?.openSettingsPage()
  })
  await button('Take it back').waitFor({ timeout: 20_000 })
  await button('Replace').click()
  await giveAnother()
  // This page asks InstaBox every few seconds, which says that a token is there: the old one.
  await sleep(9_000)
  check(
    'in Settings the same, with Take it back beside it',
    (await terminal().count()) === 1 && (await button('Take it back').count()) === 1
  )
  await shoot('6-settings')
  await typeIt()
  await copy.page!.keyboard.press('Enter')
  await terminal().waitFor({ state: 'detached', timeout: 10_000 })
  check('and it closes after the third', (await keep().count()) === 0)
  await shoot('7-settings-replaced')
} catch (error) {
  check('the proof runs to its end', false, String(error))
  await shoot('0-failed').catch(() => undefined)
} finally {
  await copy.session.dispose(copy.app ?? undefined).catch(() => undefined)
  await standIn.stop()
  rmSync(work, { recursive: true, force: true })
}
process.exit(stage.failed() === 0 ? 0 : 1)

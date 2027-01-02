// A bot puts the card for the key of InstaBox in its own chat and goes on by itself once it is connected.
// The key itself is then looked for in every place that it may not reach.
//   blood/cloud/run.sh card [PICTURES]
import { existsSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import path from 'node:path'
import {
  INSTABOX_STAND_IN_KEY,
  startInstaboxStandIn
} from '../../src/main/sandbox-providers/instabox/instabox-stand-in.test-fixture'
import { cloudKeyPrompt } from '../../src/shared/cloud-machines/cloud-keys'
import { sleep, until } from '../test-copy'
import { makeStage } from './stage'

const KEY = INSTABOX_STAND_IN_KEY
const WRONG = `ibk_${'b'.repeat(52)}`
const never = (): never => {
  throw new Error('A machine was asked for.')
}
const standIn = await startInstaboxStandIn(
  { create: never, home: never, command: never, remove: never } as never,
  'pro'
)
// The page for a key is a real one: here it is only asked for. No page finds any address but this computer's.
const SHUT = ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1 , EXCLUDE localhost']
const stage = makeStage(process.argv[2], () => ({ BLOOM_INSTABOX_STAND_IN: standIn.url }), SHUT)
const { copy, say, check, shoot, work } = stage

const filesIn = (folder: string): string[] =>
  existsSync(folder)
    ? readdirSync(folder, { recursive: true, encoding: 'utf8' })
        .map((name) => path.join(folder, name))
        .filter((file) => statSync(file, { throwIfNoEntry: false })?.isFile() === true)
    : []
const forms = (key: string): Buffer[] => [
  Buffer.from(key),
  Buffer.from(key, 'utf16le'),
  Buffer.from(Buffer.from(key).toString('base64').slice(0, -4))
]
const holds = (bytes: Buffer): boolean =>
  [KEY, WRONG].flatMap(forms).some((form) => bytes.includes(form))

async function pageHoldsIt(): Promise<string[]> {
  const page = copy.page!
  const cdp = await page.context().newCDPSession(page)
  const tree = await cdp.send('Accessibility.getFullAXTree')
  await cdp.detach()
  const seen = {
    'what a screen reader or an agent reads of the window': JSON.stringify(tree),
    'the page itself': await page.content(),
    'its text': await page.evaluate(() => document.body.innerText),
    'the saved state of the window': await page.evaluate(() =>
      JSON.stringify([localStorage, sessionStorage].map((kept) => Object.entries(kept)))
    ),
    'the store of the window': await page.evaluate(() => {
      const known = new WeakSet<object>()
      return JSON.stringify(window.__store?.getState(), (_name, value: unknown) => {
        if (typeof value !== 'object' || value === null) {
          return value
        }
        if (known.has(value)) {
          return undefined
        }
        known.add(value)
        return value instanceof Map || value instanceof Set ? [...value] : value
      })
    })
  }
  return Object.entries(seen)
    .filter(([, text]) => holds(Buffer.from(text)))
    .map(([where]) => where)
}

try {
  await stage.open()
  const page = copy.page!
  await copy.app!.evaluate(({ app, clipboard }) => {
    const failed: string[] = []
    const copied: string[] = []
    Object.assign(globalThis, { failedPages: failed, copiedTexts: copied })
    // Never the clipboard of the person at this computer.
    clipboard.writeText = (text) => void copied.push(text)
    app.on('web-contents-created', (_event, contents) => {
      contents.on('did-fail-load', (_failed, _code, _why, url) => void failed.push(url))
    })
  })
  const isFound = await copy.app!.evaluate(({ session }) =>
    Promise.all(
      [session.defaultSession, session.fromPartition('persist:orca-browser')].map((each) =>
        each.resolveHost('dashboard.instabox.sh').then(
          () => true,
          () => false
        )
      )
    )
  )
  if (isFound.some(Boolean)) {
    throw new Error('The way out is open.')
  }
  const bot = await copy.makeBot('Poppy')
  const card = page.getByRole('group', { name: 'InstaBox', exact: true })
  const field = card.getByLabel('Your key')
  const connect = card.getByRole('button', { name: 'Connect', exact: true })

  await stage.sendToBot(
    bot,
    `What can you use?\nrun: \${ORCA_CLI_COMMAND:-orca} bot connectors > ${work}/list.txt 2>&1; \${ORCA_CLI_COMMAND:-orca} bot connectors --offer instabox > ${work}/offer.txt 2>&1`
  )
  await field.waitFor({ timeout: 40_000 })
  const said = (file: string): string => readFileSync(path.join(work, file), 'utf8')
  await until(() => said('offer.txt'), Boolean)
  check(
    'the list of a bot names InstaBox and the way to connect it',
    /InstaBox \(cloud machines\).*Not connected.*--offer instabox/.test(said('list.txt')),
    said('list.txt')
  )
  check('the bot hears to wait', said('offer.txt').includes('wakes you once it is connected'))
  check('without a key nothing was asked', standIn.calls.length === 0)
  await sleep(1500)
  await shoot('1-empty')

  await card.getByRole('button', { name: 'Make a key at InstaBox' }).click()
  await sleep(1500)
  const pages = await page.evaluate(() =>
    JSON.stringify(window.__store?.getState().browserTabsByWorktree ?? {})
  )
  check(
    "the page for a key opens in Bloom's own browser",
    pages.includes('dashboard.instabox.sh') && (await copy.opened()).length === 0,
    `${pages.slice(0, 300)} ${(await copy.opened()).join()}`
  )
  const failed: string[] = await copy.app!.evaluate(() => Reflect.get(globalThis, 'failedPages'))
  check(
    'and this test itself fetched nothing from InstaBox',
    failed.some((url) => url.includes('dashboard.instabox.sh')),
    failed.join()
  )
  await copy.rpc('bots.chats.open', {
    bot,
    chatId: (
      await copy.rpc<{ bots: { id: string; chatSessionId: string }[] }>('bots.list', {})
    ).bots.find(({ id }) => id === bot)!.chatSessionId,
    focus: true
  })

  await field.click()
  await page.keyboard.insertText(WRONG)
  check(
    'typed: nowhere but in the field',
    (await pageHoldsIt()).length === 0,
    (await pageHoldsIt()).join()
  )
  await connect.click()
  await card.getByRole('alert').waitFor({ timeout: 15_000 })
  say(`     a wrong key: ${await card.getByRole('alert').innerText()}`)
  check('the field stays', await field.isVisible())
  await shoot('2-wrong')

  const heardBefore = said('one/agent-inputs.jsonl')
  await field.fill(KEY)
  const atTheKey = await pageHoldsIt()
  check('the right one: nowhere but in the field', atTheKey.length === 0, atTheKey.join())
  await card.getByRole('button', { name: 'Copy prompt' }).click()
  await card.getByRole('button', { name: 'Copied' }).waitFor({ timeout: 5000 })
  const copied: string[] = await copy.app!.evaluate(() => Reflect.get(globalThis, 'copiedTexts'))
  check(
    'with the key in the field, Copy prompt copies the prompt and no key',
    copied.length === 1 &&
      copied[0] === cloudKeyPrompt('instabox') &&
      !holds(Buffer.from(copied[0])),
    String(copied.length)
  )
  await connect.click()
  await card.getByText('Connected', { exact: true }).waitFor({ timeout: 15_000 })
  const heard = await until(
    () => said('one/agent-inputs.jsonl').slice(heardBefore.length),
    (text) => text.includes('InstaBox is connected.'),
    30_000
  )
  check(
    'the bot is woken and hears the number of machines',
    /InstaBox is connected\. The plan allows \d+ machines at the same time\./.test(heard),
    heard.slice(0, 800)
  )
  await shoot('3-connected')
  await card.getByRole('button', { name: 'Set up' }).click()
  await card.getByText('claude setup-token').waitFor({ timeout: 10_000 })
  await shoot('4-steps')
  standIn.settings.secretNames.push('CLAUDE_CODE_OAUTH_TOKEN')
  await card.getByText('Claude signs in by itself').waitFor({ timeout: 60_000 })
  check('Bloom saw the name of the token by itself', true)
  await shoot('5-done')

  const other = await copy.makeBot('Basil')
  await stage.sendToBot(
    other,
    `Now you.\nrun: \${ORCA_CLI_COMMAND:-orca} bot connectors --offer instabox > ${work}/again.txt 2>&1`
  )
  await card.getByText('Connected', { exact: true }).first().waitFor({ timeout: 40_000 })
  await until(() => said('again.txt'), Boolean)
  check('connected before: both say so at once', said('again.txt').includes('already connected'))

  await page
    .getByRole('button', { name: /^Workers run on/ })
    .first()
    .click()
  const places = page.getByRole('group', { name: 'Workers run on' })
  const place = places
    .getByRole('group', { name: 'Cloud machines' })
    .getByRole('button', { name: /InstaBox/ })
  check(
    'the list of places has one row for InstaBox, with its one line',
    (await place.innerText()).replaceAll('\n', ' ') ===
      'InstaBox 10 at a time, ready in about a minute' &&
      (await places.getByRole('button', { name: 'Add another' }).count()) === 0,
    await places.innerText()
  )
  await place.hover()
  await page.getByRole('tooltip').waitFor({ timeout: 5000 })
  check(
    'the rest stands in its tooltip and is read aloud',
    (await place.getAttribute('aria-description'))?.includes('about 3 minutes') === true
  )
  await shoot('8-workers-run-on')
  await place.click()
  await page.getByRole('button', { name: 'Only the next job' }).click()
  await page.keyboard.press('Escape')
  const { bots } = await copy.rpc<{ bots: { id: string; chatSessionId: string }[] }>(
    'bots.list',
    {}
  )
  const chosen = await until(
    () =>
      copy.rpc<{ on: string; nextOnly: boolean }>('cloudMachines.workersOn', {
        of: { sessionId: bots.find(({ id }) => id === other)!.chatSessionId }
      }),
    ({ nextOnly }) => nextOnly,
    5000
  )
  check(
    'InstaBox is chosen for only the next job',
    chosen.on === 'instabox' && chosen.nextOnly,
    JSON.stringify(chosen)
  )

  await copy.rpc('repo.add', { path: stage.project })
  const { repos } = await copy.rpc<{ repos: { id: string }[] }>('repo.list', {})
  await page.evaluate((initialRepoId) => {
    window.__store
      ?.getState()
      .openModal('new-workspace-composer', { initialRepoId, startsWorkspace: true })
  }, repos[0]!.id)
  await page.getByRole('combobox', { name: 'Run on', exact: true }).click()
  await page.getByRole('option', { name: /InstaBox/ }).waitFor({ timeout: 10_000 })
  await shoot('6-where-it-runs')
  await page.getByRole('option', { name: /InstaBox/ }).click()
  await page.getByText('Send the code of storefront to InstaBox?').waitFor({ timeout: 10_000 })
  check('a new workspace there asks first, before code leaves', true)
  await page.getByRole('button', { name: 'Cancel', exact: true }).last().click()
  await page.keyboard.press('Escape')
  await page.evaluate(() => {
    const store = window.__store?.getState()
    store?.openSettingsTarget({ pane: 'cloud-machines', repoId: null })
    store?.openSettingsPage()
  })
  await page.getByRole('button', { name: 'More about InstaBox' }).waitFor({ timeout: 10_000 })
  await shoot('7-settings')

  // ---- where the key may not be
  const report = await page.evaluate(async () => {
    const recorded = await window.api.crashReports.recordRendererError({
      boundaryId: 'app.root',
      surface: 'app-root',
      errorName: 'Error',
      errorMessage: 'a made-up crash',
      componentStack: 'at KeyCard'
    })
    return JSON.stringify([recorded, await window.api.crashReports.getLatestReport()])
  })
  check(
    'a crash report holds none',
    report.includes('a made-up crash') && !holds(Buffer.from(report)),
    report.slice(0, 400)
  )
  const inPage = await pageHoldsIt()
  check('the window holds none', inPage.length === 0, inPage.join())
  await copy.shut()
  const files = [...new Set([...filesIn(work), ...filesIn(copy.session.userDataDir)])]
  const found = files.filter((file) => holds(readFileSync(file)))
  check(
    `none of ${files.length} files holds it: the chat, its history, what the agent got, logs, crash reports`,
    files.some((file) => file.endsWith('agent-inputs.jsonl')) && found.length === 0,
    found.join(', ')
  )
  check(
    'it is kept once, sealed',
    files.filter((file) => file.endsWith('sandbox-instabox-key.enc')).length === 1
  )
} catch (error) {
  check('the proof runs to its end', false, String(error))
  await shoot('0-failed').catch(() => undefined)
} finally {
  await copy.session.dispose(copy.app ?? undefined).catch(() => undefined)
  await standIn.stop()
  rmSync(work, { recursive: true, force: true })
}
process.exit(stage.failed() === 0 ? 0 : 1)

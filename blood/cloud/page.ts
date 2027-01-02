// Claude's three steps and InstaBox's own site, without leaving the page: in a bot's chat and in Settings.
// A made-up token goes the whole way, and is then looked for in every place that it may not reach.
// Nothing real runs: `claude` and `npx` are stand-ins, and every page of the web is one of this file's own.
//   blood/cloud/run.sh page [PICTURES]   With PART=chat or PART=settings only that half.
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import {
  INSTABOX_STAND_IN_KEY,
  startInstaboxStandIn
} from '../../src/main/sandbox-providers/instabox/instabox-stand-in.test-fixture'
import { sleep, until } from '../test-copy'
import { lookFor } from './look-for'
import { makeStage } from './stage'

const TOKEN = `sk-ant-oat01-${'MadeUpToken'.repeat(8)}_1234AA`
const NEW_KEY = `ibk_${'n'.repeat(52)}`
const KEY_PAGE = 'https://dashboard.instabox.sh/api-keys'
const SHUT = '127.0.0.1:9'
const never = (): never => {
  throw new Error('A machine was asked for.')
}
const standIn = await startInstaboxStandIn(
  { create: never, home: never, command: never, remove: never } as never,
  'pro'
)
const part = process.env.PART
let work = ''
const stage = makeStage(
  process.argv[2],
  () => ({
    BLOOM_INSTABOX_STAND_IN: standIn.url,
    SHELL: path.join(work, 'steps', 'bash'),
    https_proxy: `http://${SHUT}`,
    HTTPS_PROXY: `http://${SHUT}`,
    no_proxy: '127.0.0.1,localhost',
    NO_PROXY: '127.0.0.1,localhost'
  }),
  ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1 , EXCLUDE localhost']
)
const { copy, say, check, shoot } = stage
work = stage.work
const steps = path.join(work, 'steps')
const at = (name: string): string => path.join(steps, name)
const ran = (): string[] =>
  existsSync(at('ran.txt')) ? readFileSync(at('ran.txt'), 'utf8').trim().split('\n') : []

mkdirSync(at('bin'), { recursive: true })
const script = (name: string, text: string): void =>
  writeFileSync(at(name), `#!/bin/sh\n${text}`, { mode: 0o755 })
script(
  'bash',
  `case "$2" in
  'claude setup-token' | 'npx instabox@latest'*)
    echo "$1 $2" >> ${at('ran.txt')}
    PATH=${at('bin')}:/usr/bin:/bin exec /bin/sh -c "$2" ;;
  *) exec /bin/bash "$@" ;;
esac
`
)
script(
  'bin/claude',
  `echo 'Opening browser to sign in…'
[ -e ${at('refuse')} ] && { echo 'Sign-in was cancelled.'; exit 1; }
echo $$ > ${at('pid.txt')}
stty size > ${at('size.txt')}
printf 'Paste the code here if asked > '; read -r code
printf '\\nYour token, valid for 1 year:\\n\\n\\033[33m%s\\033[0m\\n\\nKeep it safe. You cannot see it again.\\n' "$(printf %s ${Buffer.from(
    TOKEN
  )
    .toString('base64')
    .match(/.{1,20}/g)!
    .join("''")} | base64 -d)"
`
)
script(
  'bin/npx',
  `[ "$1" = instabox@latest ] || exit 9
if [ "$2" = --no-skills ]; then echo 'Signed in as Sam.'; echo 'InstaBox is ready.'; exit 0; fi
printf 'Value for %s: ' "$4"; stty -echo; read -r value; stty echo
printf %s "$value" | (sha256sum 2>/dev/null || shasum -a 256) | cut -d' ' -f1 > ${at('kept.txt')}
echo "\${#value}" > ${at('long.txt')}
echo; echo 'Saved for Claude.'
`
)

const isAlive = (pid: number): boolean => {
  try {
    return process.kill(pid, 0)
  } catch {
    return false
  }
}

const { holds, pageHoldsIt, filesIn } = lookFor([TOKEN])

/** The pages that Bloom shows, as the process that holds them knows them. */
const guests = () =>
  copy.app!.evaluate(({ webContents, session }) =>
    webContents
      .getAllWebContents()
      .filter((each) => each.getType() === 'webview')
      .map((each) => ({
        id: each.id,
        url: each.getURL(),
        usual: each.session === session.fromPartition('persist:orca-browser')
      }))
  )
/** A press of the person in the page, and what its button does then. */
const pressIn = (id: number): Promise<void> =>
  copy.app!.evaluate(async ({ webContents }, guest) => {
    const contents = webContents.fromId(guest)!
    const spot = { x: 60, y: 60, button: 'left', clickCount: 1 } as const
    contents.sendInputEvent({ type: 'mouseDown', ...spot })
    contents.sendInputEvent({ type: 'mouseUp', ...spot })
    await contents.executeJavaScript("document.querySelector('button').click()")
  }, id)
const textOf = (id: number): Promise<string> =>
  copy.app!.evaluate(
    ({ webContents }, guest) =>
      webContents.fromId(guest)!.executeJavaScript('document.body.innerText'),
    id
  )

try {
  await stage.open()
  const page = copy.page!
  // Never the clipboard of the person at this computer.
  await copy.app!.evaluate(({ clipboard }) => {
    let text = ''
    clipboard.writeText = async (next) => void (text = next)
    clipboard.readText = async () => text
    clipboard.read = async () => []
    clipboard.readBuffer = async () => Buffer.alloc(0)
  })
  const reached = await copy.app!.evaluate(
    ({ session }, { key }) => {
      const html = `<!doctype html><meta name=viewport content="width=device-width"><title>API keys</title>
<style>body{font:15px system-ui;margin:0;color:#1a1a1a;background:#fff}header{padding:14px 20px;border-bottom:1px solid #e5e5e5;font-weight:600}
main{padding:20px;max-width:520px}input{font:inherit;padding:8px 10px;border:1px solid #ccc;border-radius:8px;width:60%}button{font:inherit;padding:8px 14px;border:0;border-radius:8px;background:#111;color:#fff}
small{color:#777}code:not([hidden]){display:block;margin:16px 0;padding:12px;background:#f4f4f4;border-radius:8px;word-break:break-all}</style>
<header>Practice page</header><main><h2>API keys</h2><p><small>A stand-in for InstaBox's own page.</small></p>
<p><input aria-label="Name" value="Bloom"> <button onclick="document.querySelector('code').hidden=false;document.querySelector('code').textContent='${key}'">Create</button></p><code hidden></code></main>`
      const asked: string[] = []
      for (const each of [session.defaultSession, session.fromPartition('persist:orca-browser')]) {
        each.protocol.handle('https', (request) => {
          asked.push(request.url)
          return request.url.startsWith('https://dashboard.instabox.sh/') ||
            request.url.startsWith('https://instabox.sh')
            ? new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } })
            : new Response('', { status: 502 })
        })
      }
      Object.assign(globalThis, { askedPages: asked })
      // A Mac's browser pages pass the proxy by, so the names of the web are shut too.
      return Promise.all(
        [session.defaultSession, session.fromPartition('persist:orca-browser')].map((each) =>
          each.resolveHost('example.com').then(
            () => true,
            () => false
          )
        )
      )
    },
    { key: NEW_KEY }
  )
  if (reached.some(Boolean)) {
    throw new Error('The way out is open.')
  }

  const run = (name: string) => page.getByRole('button', { name: `Run ${name}`, exact: true })
  const make = run('claude setup-token')
  const program = run('npx instabox@latest --no-skills')
  const keep = run('npx instabox@latest secrets set CLAUDE_CODE_OAUTH_TOKEN --ai anthropic')
  const terminal = page.getByRole('region', { name: 'Terminal', exact: true })
  const ticks = (): Promise<number> => page.getByRole('listitem').getByLabel('Done').count()
  type Tabs = { tabs: { browserPageId: string; url: string }[] }
  const tabs = async (): Promise<Tabs['tabs']> => (await copy.rpc<Tabs>('browser.tabList', {})).tabs
  if (part !== 'settings') {
    // ---- the site, in a chat
    const bot = await copy.makeBot('Poppy')
    const card = page.getByRole('group', { name: 'InstaBox', exact: true })
    await stage.sendToBot(
      bot,
      `What can you use?\nrun: \${ORCA_CLI_COMMAND:-orca} bot connectors --offer instabox > ${work}/offer.txt 2>&1`
    )
    await card.getByLabel('Your key').waitFor({ timeout: 40_000 })
    await card.getByRole('button', { name: 'Make a key at InstaBox' }).click()
    const [inChat] = await until(guests, (all) => all.some(({ url }) => url === KEY_PAGE))
    const listed = (await until(tabs, (all) => all.some(({ url }) => url === KEY_PAGE))).find(
      ({ url }) => url === KEY_PAGE
    )
    // By the command line of the bot itself: what the window asks is not held.
    let reads = 0
    const readAsAgent = async (): Promise<string> => {
      const file = path.join(work, `read-${++reads}.txt`)
      await stage.sendToBot(
        bot,
        `Look.\nrun: timeout 8 \${ORCA_CLI_COMMAND:-orca} snapshot --page ${listed?.browserPageId} > ${file} 2>&1; echo "ended $?" >> ${file}`
      )
      return until(
        () => (existsSync(file) ? readFileSync(file, 'utf8') : ''),
        (text) => text.includes('ended '),
        20_000
      )
    }
    const before = await readAsAgent()
    check('in a chat an agent can help with the form', before.includes('Create'), before)
    await pressIn(inChat.id)
    check(
      'the person makes a key',
      (
        await until(
          () => textOf(inChat.id),
          (text) => text.includes(NEW_KEY),
          5_000
        )
      ).includes(NEW_KEY)
    )
    const during = await readAsAgent()
    check(
      'from the press of the person on it cannot read the page with the key',
      during.includes('ended 124') && !during.includes(NEW_KEY) && !during.includes('Create'),
      during.slice(0, 300)
    )
    say(`     it hears: ${during.slice(0, 160)}`)
    check('it says who has the page', await page.getByText('You have the page').first().isVisible())
    await shoot('1-chat-site')
    await page.getByRole('button', { name: 'Pop out', exact: true }).first().click()
    const own = page.locator('[data-own-browser-window]')
    await own.waitFor()
    await sleep(400)
    await shoot('1b-own-window')
    await own.getByRole('button', { name: 'Open in a tab', exact: true }).click()
    await own.waitFor({ state: 'detached' })
    await sleep(600)
    check(
      'Open in a tab keeps the page, with the key on it',
      (await textOf(inChat.id)).includes(NEW_KEY)
    )
    await shoot('1c-in-a-tab')
    const inTab = await readAsAgent()
    check(
      'and still no agent reads it there',
      inTab.includes('ended 124') && !inTab.includes(NEW_KEY),
      inTab.slice(0, 300)
    )
    await copy.app!.evaluate(
      ({ webContents }, id) =>
        webContents.fromId(id)!.loadURL('https://dashboard.instabox.sh/home'),
      inChat.id
    )
    const after = await readAsAgent()
    check('once the person left that page the agent has it again', after.includes('Create'), after)

    // ---- the steps, in a chat
    await card.getByLabel('Your key').fill(INSTABOX_STAND_IN_KEY)
    await card.getByRole('button', { name: 'Connect', exact: true }).click()
    await card.getByRole('button', { name: 'Set up' }).click({ timeout: 20_000 })
    await make.waitFor()
    check('nothing runs before a press', ran().length === 0 && (await terminal.count()) === 0)
    await make.evaluate((button: HTMLElement) => button.click())
    await sleep(800)
    check('a press that a script makes up starts nothing', ran().length === 0, ran().join())
    await card.getByText('Bloom sees only its name').evaluate((end) => {
      void end.scrollIntoView({ block: 'center' })
    })
    await shoot('2-steps')
    await page.setViewportSize({ width: 760, height: 940 })
    await sleep(600)
    await shoot('2b-steps-narrow')
    await page.setViewportSize({ width: 1440, height: 940 })
    await sleep(600)

    const terminalsBefore = JSON.stringify(await copy.rpc('terminal.list', {}))
    writeFileSync(at('refuse'), '')
    await make.click()
    await terminal.getByText('That did not work.').waitFor({ timeout: 20_000 })
    check('a command that failed gives no tick', (await ticks()) === 0)
    rmSync(at('refuse'))
    await make.click()
    await until(() => existsSync(at('size.txt')), Boolean)
    // A press of a test moves the focus inside the window only, and the page beside it still had it.
    await copy.app!.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0].webContents.focus()
    )
    await sleep(300)
    await page.keyboard.type('code')
    await page.keyboard.press('Enter')
    await until(ticks, (many) => many === 1, 6_000)
    check('one that ended well does', (await ticks()) === 1)
    const columns = Number(readFileSync(at('size.txt'), 'utf8').split(' ')[1])
    check('the token fits on one line', columns >= TOKEN.length, String(columns))
    await shoot('3-terminal')
    // The one place where it must be found: this also proves that the search finds it.
    const shown = await until(
      () => pageHoldsIt(page),
      (places) => places.length > 0,
      5_000
    )
    check('it shows in the terminal', shown.includes('its text'), shown.join())
    say(`     while it shows, it is in: ${shown.join(', ')}`)
    check(
      'never in what the window keeps or saves',
      !shown.some((where) => where.includes('state') || where.includes('store')),
      shown.join()
    )
    const terminalsNow = JSON.stringify(await copy.rpc('terminal.list', {}))
    check('no list of terminals has it', terminalsNow === terminalsBefore, terminalsNow)

    // Another chat and back: the card leaves the page, its terminal does not stop.
    const other = await copy.makeBot('Basil')
    await stage.sendToBot(other, 'Hello')
    await sleep(1_000)
    const { bots } = await copy.rpc<{ bots: { id: string; chatSessionId: string }[] }>(
      'bots.list',
      {}
    )
    await copy.rpc('bots.chats.open', {
      bot,
      chatId: bots.find(({ id }) => id === bot)!.chatSessionId,
      focus: true
    })
    await terminal.waitFor()
    await sleep(500)

    await program.click()
    await until(ticks, (many) => many === 2)
    check('the same terminal takes the second step', (await terminal.count()) === 1)
    await keep.click()
    await until(ran, (all) => all.length === 4)
    // The rows move up while they are painted.
    await until(
      () => page.evaluate(() => document.querySelector('.xterm-rows')?.textContent ?? ''),
      (rows) => rows.includes('Value for')
    )
    // As a person does it: two presses on the token, copy, paste.
    const where = await page.evaluate((token) => {
      const rows = [...document.querySelectorAll('.xterm-rows > div')]
      const row = rows.find((each) => each.textContent?.includes(token.slice(0, 40)))
      const box = row?.getBoundingClientRect()
      return box ? { x: box.x + 120, y: box.y + box.height / 2 } : null
    }, TOKEN)
    if (where) {
      await page.mouse.dblclick(where.x, where.y)
      // On a Mac both go by the menu.
      const press = (letter: string, channel: string, ...what: string[]): Promise<void> =>
        process.platform === 'darwin'
          ? copy.app!.evaluate(
              ({ BrowserWindow }, [name, ...rest]) =>
                BrowserWindow.getAllWindows()[0].webContents.send(name, ...rest),
              [channel, ...what]
            )
          : page.keyboard.press(`ControlOrMeta+Shift+${letter}`)
      await press('C', 'ui:appMenuSelectionAction', 'copy')
      const copied = await until(
        () => copy.app!.evaluate(async ({ clipboard }) => (await clipboard.readText()).length),
        (long) => long === TOKEN.length,
        3_000
      )
      check('two presses and copy take the whole token', copied === TOKEN.length, String(copied))
      await press('V', 'ui:appMenuPaste')
    } else {
      say('     the rows are not text here: the token is typed')
      await page.keyboard.insertText(TOKEN)
    }
    await sleep(300)
    await page.keyboard.press('Enter')
    const kept = await until(
      () => existsSync(at('kept.txt')) && readFileSync(at('kept.txt'), 'utf8').trim(),
      Boolean
    )
    check(
      `InstaBox's program got the whole token${where ? ', copied and pasted' : ''}`,
      kept === createHash('sha256').update(TOKEN).digest('hex'),
      readFileSync(at('long.txt'), 'utf8')
    )
    await sleep(600)
    check('the last tick waits for InstaBox', (await ticks()) === 2)
    await shoot('4-waits')
    standIn.settings.secretNames.push('CLAUDE_CODE_OAUTH_TOKEN')
    await card.getByText('Claude signs in by itself').waitFor({ timeout: 70_000 })
    await terminal.waitFor({ state: 'detached', timeout: 5_000 })
    check('InstaBox has it: the terminal is gone', (await terminal.count()) === 0)
    await shoot('5-done')
    check(
      'only the three fixed commands ran, each at a press',
      ran().join('|') ===
        [
          '-ilc claude setup-token',
          '-ilc claude setup-token',
          '-ilc npx instabox@latest --no-skills',
          '-ilc npx instabox@latest secrets set CLAUDE_CODE_OAUTH_TOKEN --ai anthropic'
        ].join('|'),
      ran().join('|')
    )
  }
  if (part !== 'chat') {
    // ---- Settings
    if (part) {
      await stage.connect(INSTABOX_STAND_IN_KEY)
    }
    standIn.settings.secretNames.length = 0
    await page.evaluate(() => {
      const store = window.__store?.getState()
      store?.openSettingsTarget({ pane: 'cloud-machines', repoId: null })
      store?.openSettingsPage()
    })
    const before2 = (await guests()).map(({ id }) => id)
    await page.getByRole('button', { name: 'Open InstaBox' }).click()
    const site = (
      await until(guests, (all) => all.some(({ id, url }) => !before2.includes(id) && url !== ''))
    ).find(({ id }) => !before2.includes(id))
    check(
      'in Settings the site is signed in as the browser elsewhere',
      site?.usual === true,
      JSON.stringify(await guests())
    )
    const inList = await tabs()
    check(
      'and no agent finds it',
      (part !== undefined || inList.length > 0) && !inList.some(({ url }) => url === site?.url),
      JSON.stringify(inList)
    )
    const setUp = page.getByRole('button', { name: 'Set up', exact: true })
    await setUp.waitFor({ timeout: 70_000 })
    await shoot('6-settings-site')
    await setUp.click()
    // Closed halfway: what ran stops, nothing counts as done, and it can begin again.
    await make.click()
    await until(() => existsSync(at('pid.txt')), Boolean)
    const pid = Number(readFileSync(at('pid.txt'), 'utf8'))
    await page.getByRole('button', { name: 'Close the terminal' }).click()
    await until(() => !isAlive(pid), Boolean, 6_000)
    check(
      'closed halfway: the command stops and gets no tick',
      !isAlive(pid) && (await ticks()) === 0 && (await terminal.count()) === 0
    )
    await make.click()
    await sleep(1_200)
    await page.keyboard.press('Enter')
    await until(ticks, (many) => many === 1)
    check('the steps run in Settings too', (await ticks()) === 1)
    await shoot('7-settings-all')
    await page.setViewportSize({ width: 760, height: 1300 })
    await sleep(600)
    await shoot('8-narrow')
    await page.setViewportSize({ width: 1440, height: 940 })
    await page.getByRole('button', { name: 'Close the terminal' }).click()
    await page.getByRole('button', { name: 'Close the browser' }).click()
    await sleep(500)
    check(
      'closed: page and terminal are gone',
      (await terminal.count()) === 0 && !(await guests()).some(({ id }) => id === site?.id)
    )
  }
  // ---- where the token may not be
  const left = await pageHoldsIt(page)
  check('the window holds none of it', left.length === 0, left.join())
  const report = await page.evaluate(async () => {
    await window.api.crashReports.recordRendererError({
      boundaryId: 'app.root',
      surface: 'app-root',
      errorName: 'Error',
      errorMessage: 'a made-up crash',
      componentStack: 'at PrivateTerminal'
    })
    return JSON.stringify(await window.api.crashReports.getLatestReport())
  })
  check(
    'a crash report holds none',
    report.includes('a made-up crash') && !holds(Buffer.from(report))
  )
  const asked: string[] = await copy.app!.evaluate(() => Reflect.get(globalThis, 'askedPages'))
  say(`     pages asked for, all answered here: ${[...new Set(asked)].join(' ')}`)
  await copy.shut()
  const files = [...new Set([...filesIn(work), ...filesIn(copy.session.userDataDir)])]
  const found = files.filter((file) => holds(readFileSync(file)))
  check(
    `none of ${files.length} files holds it: chats, what the agents got, logs, saved terminals`,
    (part === 'settings' || files.some((file) => file.endsWith('agent-inputs.jsonl'))) &&
      found.length === 0,
    found.join(', ')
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

// Command K in a hidden practice Bloom: what the empty window shows, that plain words go to the right
// thing, the page inside the window, the question before quitting, the keys in and outside a terminal,
// and the pictures for the hand-in.
//   blood/command-k/run.sh [PICTURES]
import { rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { sleep, until } from '../test-copy'
import { makeStage } from '../cloud/stage'

const pictures = process.argv[2]
const stage = makeStage(pictures, () => ({ LANG: 'en_US.UTF-8', LC_ALL: 'en_US.UTF-8' }), [
  '--lang=en-US'
])
const { copy, say, check, shoot, work } = stage
const mac = process.platform === 'darwin'
/** The key that opens the window, and the one that does so in a terminal. */
const KEY: [string, Modifier[]] = mac ? ['k', ['meta']] : ['k', ['control']]
const SECOND: [string, Modifier[]] = mac ? ['j', ['meta']] : ['p', ['control', 'shift']]

const WINDOW = '[data-slot="command-dialog-content"]'
const windowOfCommands = () => copy.page!.locator(WINDOW)
const isOpen = async (): Promise<boolean> => (await windowOfCommands().count()) > 0
const chosenRow = (): Promise<string> =>
  copy.page!.evaluate(
    (selector) =>
      document
        .querySelector<HTMLElement>(`${selector} [cmdk-item][data-selected="true"]`)
        ?.innerText.replace(/\s+/g, ' ') ?? '',
    WINDOW
  )
/** Every heading and row of the list, top to bottom. */
const lines = (): Promise<string[]> =>
  copy.page!.evaluate(
    (selector) =>
      Array.from(
        document.querySelectorAll<HTMLElement>(
          `${selector} [cmdk-list] [cmdk-item], ${selector} [cmdk-list] .font-semibold.text-muted-foreground`
        )
      ).map((node) =>
        node.hasAttribute('cmdk-item')
          ? `  ${node.innerText.replace(/\s+/g, ' ')}`
          : node.innerText.trim()
      ),
    WINDOW
  )

/** The name of the page inside the window, as it stands in the field. */
const pageName = (): Promise<string> =>
  copy.page!.evaluate(
    (selector) =>
      document
        .querySelector<HTMLElement>(`${selector} [data-cmdk-input-wrapper] button`)
        ?.innerText.trim() ?? '',
    WINDOW
  )

/** A key as the computer sends it, so the main process sees it first as with a real keyboard. */
type Modifier = 'control' | 'shift' | 'meta'

async function press(key: string, modifiers: Modifier[] = []): Promise<void> {
  await copy.app!.evaluate(
    ({ BrowserWindow }, { key, modifiers }) => {
      const contents = BrowserWindow.getAllWindows()[0]!.webContents
      for (const type of ['keyDown', 'keyUp'] as const) {
        contents.sendInputEvent({ type, keyCode: key, modifiers })
      }
    },
    { key, modifiers }
  )
}

async function opens(key: string, modifiers: Modifier[], ms = 5000): Promise<boolean> {
  await press(key, modifiers)
  const open = await windowOfCommands()
    .waitFor({ timeout: ms })
    .then(
      () => true,
      () => false
    )
  await sleep(open ? 900 : 0)
  return open
}

async function shut(): Promise<void> {
  if (await isOpen()) {
    await copy.page!.keyboard.press('Escape')
    await windowOfCommands()
      .waitFor({ state: 'detached', timeout: 5000 })
      .catch(() => undefined)
  }
}

async function type(words: string): Promise<string> {
  await windowOfCommands().locator('input').fill('')
  await copy.page!.keyboard.insertText(words)
  await sleep(800)
  return chosenRow()
}

/** Opens the window with its key, types, and says which row Enter would take. */
async function ask(words: string): Promise<string> {
  if (!(await isOpen())) {
    await opens(...KEY)
  }
  return type(words)
}

const store = <T>(read: string): Promise<T> =>
  copy.page!.evaluate(
    (body) => new Function('s', `return ${body}`)(window.__store!.getState()),
    read
  )

try {
  await stage.open()
  say('Bloom is open')
  await copy.rpc('repo.add', { path: stage.project })
  for (const name of ['Poppy', 'Sorrel', 'Juniper']) {
    await copy.makeBot(name)
  }
  const page = copy.page!
  await sleep(1500)

  // The empty window.
  check('its key opens the window', await opens(...KEY))
  await shut()
  check('its second key opens it too', await opens(...SECOND))
  const empty = await lines()
  const groups = empty.filter((line) => !line.startsWith('  '))
  say(`groups: ${groups.join(' | ')}`)
  check(
    'the empty window lists the commands in their groups',
    ['Go to', 'New', 'Look and layout', 'Computers', 'Settings'].every((group) =>
      groups.includes(group)
    )
  )
  if (pictures) {
    writeFileSync(path.join(pictures, 'rows-start-page.txt'), `${empty.join('\n')}\n`)
  }
  await shoot('empty')
  await page.evaluate((selector) => {
    document.querySelector(`${selector} [cmdk-list]`)?.scrollTo(0, 1500)
  }, WINDOW)
  await sleep(400)
  await shoot('scrolled')

  // Type and go.
  let first = await ask('usage')
  check('"usage": Stats & usage is the chosen row', first.includes('Stats & usage'), first)
  await shoot('usage')
  await page.keyboard.press('Enter')
  const went = await until(
    () => page.evaluate(() => document.body.innerText.includes('Stats & usage')),
    Boolean,
    8000
  )
  check('Enter goes to the page Stats & usage and the window is gone', went && !(await isOpen()))
  await shoot('usage-went')

  first = await ask('dark')
  check('"dark": Dark look is the chosen row', first.includes('Dark look'), first)
  await shoot('dark')
  await page.keyboard.press('Enter')
  await sleep(800)
  check('Enter makes Bloom dark', (await store<string>('s.settings.theme')) === 'dark')

  first = await ask('usgae')
  check('a mistake, "usgae", still finds Stats & usage', first.includes('Stats & usage'), first)
  await shoot('mistake')

  // The page inside the window.
  first = await type('shortcuts')
  check(
    '"shortcuts": Keyboard shortcuts is the chosen row',
    first.includes('Keyboard shortcuts'),
    first
  )
  first = await type('appearance')
  check('"appearance": the page Appearance is the chosen row', first.includes('Appearance'), first)
  await page.keyboard.press('ArrowRight')
  await sleep(700)
  const parts = await lines()
  check(
    'the right arrow opens the parts of that page',
    (await pageName()) === 'Appearance' && parts.length > 2,
    parts.slice(0, 4).join(' / ')
  )
  await shoot('more')
  await page.keyboard.press('ArrowLeft')
  await sleep(700)
  check(
    'the left arrow goes back to the same row',
    (await chosenRow()).includes('Appearance') &&
      (await windowOfCommands().locator('input').inputValue()) === 'appearance'
  )

  // Nothing that ends something happens at once.
  first = await type('quit')
  check('"quit": Quit Bloom is the chosen row', first.includes('Quit Bloom'), first)
  await page.keyboard.press('Enter')
  await sleep(700)
  const question = await lines()
  check(
    'Enter on Quit Bloom asks first',
    (await isOpen()) && (await pageName()) === 'Quit Bloom?' && question.length === 2,
    question.join(' / ')
  )
  await shoot('question')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await sleep(600)
  check(
    '"No, go back" leaves Bloom running and the window open',
    (await isOpen()) && (await windowOfCommands().locator('input').inputValue()) === 'quit'
  )
  await shut()

  // What it found before is still there: @ shows only the bots.
  await opens(...KEY)
  await page.keyboard.type('@')
  await sleep(700)
  const bots = await lines()
  check(
    '@ still shows only the bots',
    (await pageName()).startsWith('Bots') && bots.some((line) => line.includes('Poppy')),
    bots.slice(0, 4).join(' / ')
  )
  await shoot('bots')
  await shut()

  // Back to the chats, then a terminal.
  first = await ask('new bot')
  check('"new bot": New bot is the chosen row', first.includes('New bot'), first)
  await page.keyboard.press('Enter')
  const dialog = page.getByRole('dialog').filter({ hasText: /bot/i })
  check(
    'Enter opens the dialog for a new bot',
    await dialog
      .first()
      .waitFor({ timeout: 8000 })
      .then(
        () => true,
        () => false
      )
  )
  await shoot('new-bot')
  await page.keyboard.press('Escape')
  await sleep(500)

  await page.evaluate(async () => {
    const state = window.__store!.getState()
    const repo = state.repos[0]!
    await state.fetchWorktrees(repo.id)
    const worktree = window.__store!.getState().worktreesByRepo[repo.id]?.[0]
    if (worktree) {
      window.__store!.getState().setActiveWorktree(worktree.id)
    }
  })
  await sleep(1500)
  first = await ask('terminal')
  check('"terminal": New terminal is the chosen row', /terminal/i.test(first), first)
  await page.keyboard.press('Enter')
  const terminal = page.locator('.xterm-helper-textarea').first()
  const hasTerminal = await terminal.waitFor({ state: 'attached', timeout: 15_000 }).then(
    () => true,
    () => false
  )
  check('Enter opens a terminal', hasTerminal)
  if (hasTerminal) {
    await sleep(1500)
    await terminal.focus()
    await sleep(300)
    check(
      mac ? 'in a terminal, Cmd K opens it too' : 'in a terminal, Ctrl K stays with the shell',
      (await opens(...KEY, 2000)) === mac
    )
    await shut()
    await terminal.focus()
    check('in a terminal, the second key opens the window', await opens(...SECOND))
    const here = await lines()
    if (pictures) {
      writeFileSync(path.join(pictures, 'rows-terminal.txt'), `${here.join('\n')}\n`)
    }
    const groupsHere = here.filter((line) => !line.startsWith('  '))
    check(
      'after where you were, the commands of this terminal come first',
      groupsHere.indexOf('This terminal') === groupsHere.indexOf('Where you were') + 1,
      groupsHere.join(' / ')
    )
    await shoot('terminal')
    first = await type('clear')
    check('"clear": Clear the terminal is the chosen row', /clear/i.test(first), first)
    await page.keyboard.press('Enter')
    await sleep(800)
    check(
      'after it the terminal has the keyboard again',
      await page.evaluate(
        () => document.activeElement?.classList.contains('xterm-helper-textarea') === true
      )
    )
    const panes = (): Promise<number> => page.locator('.pane:visible').count()
    const before = await panes()
    await opens(...SECOND)
    first = await type('split')
    check('"split": Split right is the chosen row', first.includes('Split right'), first)
    await page.keyboard.press('Enter')
    const after = await until(panes, (count) => count > before, 8000)
    check('Enter splits the terminal', after > before, `${before} -> ${after}`)
  }

  // Narrow.
  await shut()
  await page.setViewportSize({ width: 560, height: 720 })
  await sleep(600)
  await press(...SECOND)
  await windowOfCommands()
    .waitFor({ timeout: 5000 })
    .catch(() => undefined)
  await sleep(900)
  await shoot('narrow')
  await type('usage')
  await shoot('narrow-usage')
  await shut()
} catch (error) {
  check('the proof ran to its end', false, String(error))
} finally {
  await copy.shut().catch(() => undefined)
  rmSync(work, { recursive: true, force: true })
}
process.exit(stage.failed() === 0 ? 0 : 1)

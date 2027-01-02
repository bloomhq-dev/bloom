// What the proofs share: a practice project, a hidden Bloom with a folder of its own, and what it says and shows.
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { sleep, TestCopy, until } from '../test-copy'

export type Stage = ReturnType<typeof makeStage>

export function makeStage(
  pictures: string | undefined,
  extraEnv: () => Record<string, string>,
  extraArgs: string[] = []
) {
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

  const copy = new TestCopy('one', work)
  async function open(): Promise<void> {
    await copy.open(
      {
        ...extraEnv(),
        ...(process.env.ORCA_ORCAD_TEMPLATE_PATH
          ? { ORCA_ORCAD_TEMPLATE_PATH: process.env.ORCA_ORCAD_TEMPLATE_PATH }
          : {})
      },
      extraArgs
    )
    // A server has no keychain to ask; on a Mac the test program adds a pretend one.
    await copy.app!.evaluate(({ safeStorage }) => {
      if (process.platform === 'linux') {
        safeStorage.setUsePlainTextEncryption(true)
      }
    })
    // Never the clipboard of the person at this computer.
    await copy.app!.evaluate(({ clipboard }) => {
      let text = ''
      clipboard.writeText = async (next) => void (text = next)
      clipboard.readText = async () => text
      clipboard.read = async () => []
      clipboard.readBuffer = async () => Buffer.alloc(0)
    })
    await copy.page!.setViewportSize({ width: 1440, height: 940 })
  }

  async function shoot(name: string): Promise<void> {
    if (!pictures) {
      return
    }
    mkdirSync(pictures, { recursive: true })
    const page = copy.page!
    // Ends light, as it began: a hidden window only paints anew when something changes.
    for (const theme of ['dark', 'light'] as const) {
      await page.evaluate(async (next) => {
        await window.__store?.getState().updateSettings({ theme: next })
      }, theme)
      await sleep(500)
      const cdp = await page.context().newCDPSession(page)
      const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' })
      await cdp.detach()
      writeFileSync(path.join(pictures, `${name}-${theme}.png`), Buffer.from(data, 'base64'))
    }
  }

  /** The stand-in agent of a bot can now run `give-part 1`, which starts a worker that writes one file. */
  function canGiveParts(seconds: number, last = `run: sleep ${seconds}; finish-job`): void {
    writeFileSync(
      path.join(work, 'one', 'bin', 'give-part'),
      `#!/bin/sh
part=$1; shift
exec "\${ORCA_CLI_COMMAND:-orca}" orchestration worker-start --repo ${project} --agent claude --task-title "Part $part" --spec "$(printf 'Write part %s.\\nrun: echo %s > part-%s.txt && git add -A && git commit -qm "Part %s"\\n${last}\\n' "$part" "$part" "$part" "$part")" --json "$@"
`,
      { mode: 0o755 }
    )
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
    await chat.locator('[data-native-chat-prompt-editor]').click()
    await page.keyboard.insertText(text)
    await chat.getByRole('button', { name: 'Send', exact: true }).click()
    return sessionId
  }

  async function openPlaceToConnect(): Promise<void> {
    await copy.page!.evaluate(() => {
      const store = window.__store?.getState()
      store?.openSettingsTarget({ pane: 'cloud-machines', repoId: null })
      store?.openSettingsPage()
    })
    await instabox().getByLabel('Your key').waitFor({ timeout: 20_000 })
  }
  const instabox = () => copy.page!.locator('form').filter({ hasText: 'Snapshots' })

  async function giveKey(key: string): Promise<void> {
    await instabox().getByLabel('Your key').fill(key)
    await instabox().getByRole('button', { name: 'Connect', exact: true }).click()
  }

  /** In Settings, as a person does it. */
  async function connect(key: string): Promise<void> {
    await openPlaceToConnect()
    await giveKey(key)
    await copy.page!.getByText('Connected', { exact: true }).waitFor({ timeout: 30_000 })
    await copy.page!.getByRole('button', { name: 'Back to app' }).click()
  }

  const isRescued = (file: string): boolean =>
    git('for-each-ref', '--format=%(refname)', 'refs/bloom/rescued')
      .split('\n')
      .some((ref) => ref && git('ls-tree', '--name-only', ref).includes(file))

  return {
    work,
    project,
    git,
    copy,
    say,
    check,
    failed: () => failed,
    open,
    shoot,
    canGiveParts,
    sendToBot,
    openPlaceToConnect,
    instabox,
    giveKey,
    connect,
    isRescued
  }
}

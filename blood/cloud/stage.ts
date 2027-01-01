// What the proofs share: a practice project, a hidden Bloom with a folder of its own, and what it says and shows.
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { sleep, TestCopy } from '../test-copy'

export type Stage = ReturnType<typeof makeStage>

export function makeStage(pictures: string | undefined, extraEnv: () => Record<string, string>) {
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
    await copy.open({
      ...extraEnv(),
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

  async function shoot(name: string): Promise<void> {
    if (!pictures) {
      return
    }
    mkdirSync(pictures, { recursive: true })
    const page = copy.page!
    for (const theme of ['light', 'dark'] as const) {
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

  const isRescued = (file: string): boolean =>
    git('for-each-ref', '--format=%(refname)', 'refs/bloom/rescued')
      .split('\n')
      .some((ref) => ref && git('ls-tree', '--name-only', ref).includes(file))

  return { work, project, git, copy, say, check, failed: () => failed, open, shoot, isRescued }
}

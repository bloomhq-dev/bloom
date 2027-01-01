// A hidden copy of Bloom with a home, a search path and a stand-in agent of its own.
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  appendFileSync
} from 'node:fs'
import path from 'node:path'
import type { ElectronApplication, Page, TestInfo } from '@stablyai/playwright-test'
import { createRestartSession } from '../tests/e2e/desktop/electron-fixtures/orca-restart'

export const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
export async function until<T>(
  read: () => Promise<T> | T,
  good: (value: T) => boolean,
  ms = 25_000
): Promise<T> {
  const end = Date.now() + ms
  let value = await read()
  while (!good(value) && Date.now() < end) {
    await sleep(150)
    value = await read()
  }
  return value
}

export class TestCopy {
  readonly session: ReturnType<typeof createRestartSession>
  readonly log: string
  app: ElectronApplication | null = null
  page: Page | null = null

  constructor(
    readonly name: string,
    private readonly work: string
  ) {
    const folder = path.join(work, name)
    mkdirSync(path.join(folder, 'bin'), { recursive: true })
    this.log = path.join(folder, 'agent.jsonl')
    const wrapper = path.join(folder, 'bin', 'claude')
    const stub = path.resolve('tests/e2e/fixtures/structured-claude-stub.cjs')
    writeFileSync(wrapper, `#!/bin/sh\nexec "${process.execPath}" "${stub}" "${this.log}" "$@"\n`)
    chmodSync(wrapper, 0o755)
    this.session = createRestartSession(
      { project: { metadata: { orcaHeadful: false } } } as unknown as TestInfo,
      { PATH: `${path.join(folder, 'bin')}:/usr/bin:/bin:/usr/sbin:/sbin` }
    )
    // Never the name of the real computer, which would stand in every picture.
    const data = path.join(this.session.userDataDir, 'orca-data.json')
    const saved = JSON.parse(readFileSync(data, 'utf8')) as { settings: object }
    const machineName = name === 'one' ? 'MacBook Pro' : 'Mac mini'
    writeFileSync(data, JSON.stringify({ ...saved, settings: { ...saved.settings, machineName } }))
  }

  async open(extraEnv: Record<string, string> = {}, extraArgs: string[] = []): Promise<void> {
    const onStderr = (chunk: string) =>
      appendFileSync(path.join(this.work, `${this.name}.err`), chunk)
    Object.assign(this, await this.session.launch({ onStderr, extraEnv, extraArgs }))
    // Bloom puts the path of the login shell first, and this computer may have a `gh` of its own there.
    await this.app!.evaluate(
      (_electron, bin) => void (process.env.PATH = `${bin}:${process.env.PATH}`),
      path.join(this.work, this.name, 'bin')
    )
    // No page of a browser opens: what Bloom would open is written down.
    await this.app!.evaluate(({ shell }) => {
      const opened: string[] = []
      Object.assign(globalThis, { openedPages: opened })
      shell.openExternal = async (url) => {
        opened.push(url)
      }
    })
  }

  async shut(): Promise<void> {
    await this.session.close(this.app!)
    this.app = this.page = null
  }

  readonly opened = (): Promise<string[]> =>
    this.app!.evaluate(() => (globalThis as unknown as { openedPages: string[] }).openedPages)

  readonly rpc = <T>(method: string, params: object): Promise<T> =>
    this.page!.evaluate(
      async (call) => {
        const answer = (await window.api.runtime.call(call as never)) as {
          ok: boolean
          result: unknown
        }
        if (!answer.ok) {
          throw new Error(`${call.method}: ${JSON.stringify(answer)}`)
        }
        return answer.result
      },
      { method, params }
    ) as Promise<T>

  async makeBot(name: string): Promise<string> {
    const { bot } = await this.rpc<{ bot: { id: string } }>('bots.create', {
      name,
      agent: 'claude',
      permissionMode: 'full-access'
    })
    return bot.id
  }

  /** How each run of the agent was started. */
  readonly launches = (): string[] =>
    existsSync(this.log) ? readFileSync(this.log, 'utf8').split('\n').filter(Boolean) : []
}

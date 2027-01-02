// Where workers run, in a hidden practice Bloom with two practice servers on this computer. Real:
// Bloom, both servers, pairing, the starts and their answers. Not real: the agents.
//   blood/where-it-runs/run.sh [PICTURES]
import { execFileSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import {
  cliServeProfile,
  startCliServe,
  type CliServe
} from '../../tests/e2e/remote/paired-runtime/client-hosts/orca-serve-cli-host'
import { sleep, until } from '../test-copy'
import { makeStage } from '../cloud/stage'

const pictures = process.argv[2]
const stage = makeStage(pictures, () => ({ LANG: 'en_US.UTF-8', LC_ALL: 'en_US.UTF-8' }), [
  '--lang=en-US'
])
const { copy, say, check, failed, shoot, work, project } = stage

const give = path.join(work, 'one', 'bin', 'give')
writeFileSync(
  give,
  `#!/bin/sh
title=$1; repo=$2; shift 2
exec "\${ORCA_CLI_COMMAND:-orca}" orchestration worker-start --repo "$repo" --agent claude --more-workers --task-title "$title" --spec "$(printf 'Do this.\\nrun: echo $$ >> ${work}/sleepers; exec sleep 917\\n')" --json "$@"
`,
  { mode: 0o755 }
)

type Server = { name: string; serve: CliServe; repo: string; pid: () => number }
const servers: Server[] = []

async function startServer(name: string): Promise<Server> {
  const folder = path.join(work, name)
  const bin = path.join(folder, 'bin')
  const repo = path.join(folder, 'storefront')
  mkdirSync(bin, { recursive: true })
  execFileSync('git', ['clone', '-q', project, repo])
  const claude = path.join(bin, 'claude')
  writeFileSync(
    claude,
    // A flag file makes this server's agent slow to come up, or not come up at all.
    `#!/bin/sh
case "$*" in *stream-json*)
  [ -f "${folder}/slow" ] && sleep 25
  [ -f "${folder}/broken" ] && { echo "Claude could not start on this server" >&2; exit 1; } ;;
esac
exec "${process.execPath}" "${path.resolve('tests/e2e/fixtures/structured-claude-stub.cjs')}" "${path.join(folder, 'agent.jsonl')}" "$@"
`
  )
  chmodSync(claude, 0o755)
  const profile = cliServeProfile(folder)
  const serve = await startCliServe(profile, { PATH: `${bin}:/usr/bin:/bin:/usr/sbin:/sbin` })
  execFileSync(process.execPath, ['out/cli/index.js', 'repo', 'add', '--path', repo], {
    env: profile.env,
    stdio: 'ignore'
  })
  const server = {
    name,
    serve,
    repo,
    pid: () =>
      Number(JSON.parse(readFileSync(path.join(profile.userDataDir, 'orcad.lock'), 'utf8')).pid)
  }
  servers.push(server)
  const pairingUrl = String(Object(serve.readiness.pairing).url)
  await copy.page!.evaluate(
    async ({ name, pairingCode }) => {
      const { environment } = await window.api.runtimeEnvironments.addFromPairingCode({
        name,
        pairingCode
      })
      const store = window.__store!.getState()
      store.setRuntimeEnvironments(await window.api.runtimeEnvironments.list())
      await store.refreshRuntimeEnvironmentStatus(environment.id)
    },
    { name, pairingCode: pairingUrl }
  )
  say(`${name} is paired`)
  return server
}

const page = () => copy.page!
/** The running workers of the chat in view: the chip above the message field, and its list. */
const chip = () => page().locator('[data-worker-dock-pill]:visible').first()
const strip = () =>
  page()
    .locator('[data-native-chat-background-tasks="true"]')
    .filter({ has: page().locator('[data-worker-dock-pill]:visible') })
    .first()
const stripText = async (): Promise<string> =>
  (await chip().count()) ? (await chip().innerText()).replace(/\s+/g, ' ').trim() : ''
/** The "Started" lines of the chat in view, as drawn. */
const steps = (): Promise<string[]> =>
  page().evaluate(() =>
    Array.from(document.querySelectorAll<HTMLElement>('[class*="container/agent-row"]'))
      .filter((node) => node.offsetParent !== null && /Started|updates/.test(node.innerText))
      .map((node) => {
        // What a person reads, without the words for a screen reader.
        const drawn = document.createElement('div')
        drawn.innerHTML = node.innerHTML
        drawn.querySelectorAll('.sr-only').forEach((part) => part.remove())
        return (drawn.textContent ?? '').replace(/\s+/g, ' ').trim()
      })
  )

const chats = new Map<string, { bot: string; session: string }>()
async function chatOf(name: string, lines: string[]): Promise<void> {
  const bot = await copy.makeBot(name)
  const session = await stage.sendToBot(bot, ['Hand this out.', ...lines].join('\n'))
  chats.set(name, { bot, session })
}
async function back(name: string): Promise<void> {
  const { bot, session } = chats.get(name)!
  await copy.rpc('bots.chats.open', { bot, chatId: session, focus: true })
  await sleep(1200)
}

const line = (title: string, server?: Server): string =>
  `run: give "${title}" ${server ? `${server.repo} --on ${server.name}` : project} --worktree new-top-level`

async function waitStrip(good: (text: string) => boolean, ms = 90_000): Promise<string> {
  return until(stripText, good, ms)
}

async function openList(): Promise<string> {
  await chip().click()
  await sleep(900)
  return (await strip().innerText()).replace(/\s+/g, ' ').trim()
}
const closeList = async (): Promise<void> => {
  await page().keyboard.press('Escape')
  await sleep(500)
}

let heard = 0
async function report(what: string): Promise<void> {
  for (const launch of copy.launches().slice(heard)) {
    if (launch.startsWith('{"ran"')) {
      say(`${what} | ${launch.slice(0, 700)}`)
    }
  }
  heard = copy.launches().length
  say(`${what} | strip: ${await stripText()}`)
  for (const step of await steps()) {
    say(`${what} | step: ${step}`)
  }
}

/** A worker stays named where it was put, also when "Workers on" says another computer by now. */
async function menuSwitched(server: Server): Promise<void> {
  const here = process.platform === 'darwin' ? 'this Mac' : 'this computer'
  const environmentId = await page().evaluate(
    async (name) =>
      (await window.api.runtimeEnvironments.list()).find((entry) => entry.name === name)?.id ?? '',
    server.name
  )
  const choose = (chat: string, on: string): Promise<unknown> =>
    copy.rpc('cloudMachines.setWorkersOn', {
      of: { sessionId: chats.get(chat)!.session },
      on,
      nextOnly: false
    })

  await chatOf('Basil', [line('Count the stock')])
  await waitStrip((text) => text.includes('1 running') && text.includes(here))
  await choose('Basil', `server:${environmentId}`)
  await sleep(2500)
  await report('2b here, menu elsewhere')
  await shoot('2b-this-computer')
  const started = await steps()
  check(
    `a worker here says ${here}, whatever the menu says since`,
    (await stripText()).endsWith(here) && started.length === 1 && started[0]!.includes(here),
    `${await stripText()} / ${started.join(' / ')}`
  )
  await openList()
  await shoot('2b-this-computer-list')
  await closeList()
  await page().setViewportSize({ width: 760, height: 620 })
  await sleep(900)
  await shoot('2b-this-computer-narrow')
  await page().setViewportSize({ width: 1440, height: 940 })

  // The same chat, now with a worker the menu sends away, and the menu back again.
  await stage.sendToBot(
    chats.get('Basil')!.bot,
    `And this.\nrun: give "Count the returns" ${server.repo} --worktree new-top-level`
  )
  await waitStrip((said) => said.includes('2 computers'))
  await choose('Basil', 'here')
  await sleep(2500)
  await report('2b menu back')
  check('the one the menu sent away keeps its server', (await openList()).includes(server.name))
  await shoot('2b-two-computers-list')
  await closeList()
}

async function run(): Promise<void> {
  await stage.open()
  if (process.env.ONLY === 'here') {
    await copy.rpc('repo.add', { path: project })
    await chatOf('Poppy', [line('Check the prices')])
    await sleep(15_000)
    await report('here')
    await shoot('1-here-only')
    return
  }
  say('Bloom is open')
  await copy.rpc('repo.add', { path: project })
  await page().evaluate(() => window.__store?.getState().setSidebarOpen?.(true))

  // No other computer known: nothing is said.
  await chatOf('Poppy', [line('Check the prices')])
  await waitStrip((text) => text.includes('1'))
  await sleep(2500)
  await report('1 here only')
  await shoot('1-here-only')
  check(
    'only this computer: no computer anywhere in the chat',
    (await page().locator('[data-worker-computer]:visible').count()) === 0
  )

  const attic = await startServer('attic')
  if (process.env.ONLY === 'menu') {
    await menuSwitched(attic)
    return
  }
  await chatOf('Sorrel', [line('Returns form', attic), line('Gift cards', attic)])
  await waitStrip((text) => /2 running/.test(text) && text.includes('attic'))
  await sleep(3000)
  await report('2 one server')
  await shoot('2-one-server')
  check('one server is named once on the strip', (await stripText()).split('attic').length === 2)
  const started = await steps()
  check(
    'and once on the line of the two starts',
    started.length === 1 && started[0]!.split('attic').length === 2,
    started.join(' / ')
  )
  await page().locator('[data-native-chat-bot-fold-toggle]:visible').first().click()
  await sleep(1200)
  await report('2 opened')
  await shoot('2-one-server-steps')
  const opened = await steps()
  const starts = opened.filter((step) => step.startsWith('Started'))
  check(
    'opened, only the first start says it',
    starts.length === 2 && starts.filter((step) => step.includes('attic')).length === 1,
    opened.join(' / ')
  )
  await page().locator('[data-native-chat-bot-fold-toggle]:visible').first().click()
  say(`list: ${await openList()}`)
  await shoot('2-one-server-list')
  await strip().locator('[data-worker-dock-row]').first().hover()
  await sleep(1500)
  await shoot('2-one-server-card')
  await page().mouse.move(5, 5)
  await closeList()

  await menuSwitched(attic)

  const studio = await startServer('studio')
  await chatOf('Juniper', [
    line('Search by color', attic),
    line('Dark checkout', studio),
    line('Product photos')
  ])
  await waitStrip((text) => /3 running/.test(text) && text.includes('3 computers'))
  await sleep(3000)
  await report('3 three computers')
  await shoot('3-three-computers')
  const list = await openList()
  say(`list: ${list}`)
  await shoot('3-three-computers-list')
  check(
    'three computers are headings in the list',
    (await strip().locator('[data-worker-dock-computer]').count()) === 3,
    list
  )
  await page().setViewportSize({ width: 760, height: 620 })
  await sleep(900)
  await shoot('3-three-computers-list-narrow')
  await closeList()
  await shoot('3-three-computers-narrow')
  await back('Sorrel')
  await shoot('2-one-server-narrow')
  await report('2 narrow')
  await page().setViewportSize({ width: 1440, height: 940 })

  // A server whose agent takes its time: the start is sent and not yet answered.
  writeFileSync(path.join(work, 'studio', 'slow'), '')
  await chatOf('Clover', [line('Stock warnings', studio)])
  await waitStrip((text) => text.includes('studio'), 40_000)
  await sleep(1000)
  await report('4 starting')
  await shoot('4-starting')
  say(`list: ${await openList()}`)
  await shoot('4-starting-list')
  await closeList()
  await waitStrip((text) => /1 running/.test(text) && !/starting/i.test(text))
  await sleep(1000)
  await report('4 answered')
  await shoot('4-answered')
  rmSync(path.join(work, 'studio', 'slow'))

  // A server that cannot start the agent.
  writeFileSync(path.join(work, 'studio', 'broken'), '')
  await chatOf('Fern', [line('Translate the emails', studio)])
  await sleep(12_000)
  await report('5 failed')
  await shoot('5-failed')
  if (await chip().count()) {
    say(`list: ${await openList()}`)
    await shoot('5-failed-list')
    await closeList()
  }
  rmSync(path.join(work, 'studio', 'broken'))

  // A start that is refused before anything is sent.
  await chatOf('Thistle', [
    `run: give "Print labels" ${attic.repo}-gone --on ${attic.name} --worktree new-top-level`
  ])
  await sleep(8000)
  await report('5b refused')
  await shoot('5b-refused')

  await back('Sorrel')
  await attic.serve.stop()
  say('attic is stopped')
  await waitStrip((text) => text.includes('cannot be reached'), 120_000)
  await sleep(2000)
  await report('6 server gone')
  await shoot('6-server-gone')
  check('a server that is gone is said', (await stripText()).includes('attic cannot be reached'))
  say(`list: ${await openList()}`)
  await shoot('6-server-gone-list')
  await closeList()
}

/** The pretend work, by the numbers it wrote down itself, and only while such a number still is that sleep. */
function stopSleepers(): void {
  const file = path.join(work, 'sleepers')
  const numbers = existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean) : []
  for (const pid of numbers) {
    try {
      const command = execFileSync('ps', ['-p', pid, '-o', 'command='], { encoding: 'utf8' })
      if (command.trim() === 'sleep 917') {
        process.kill(Number(pid))
      }
    } catch {
      // It has ended.
    }
  }
}

try {
  await run()
} catch (error) {
  check('the proof runs to its end', false, String(error))
  await shoot('0-failed').catch(() => undefined)
  console.log(await stripText().catch(() => ''))
  console.log(copy.launches().slice(-4).join('\n').slice(0, 3000))
} finally {
  await copy.session.dispose(copy.app ?? undefined).catch(() => undefined)
  for (const { serve } of servers) {
    await serve.stop().catch(() => undefined)
  }
  stopSleepers()
  if (!process.env.KEEP) {
    rmSync(work, { recursive: true, force: true })
  }
  say(process.env.KEEP ? `kept: ${work}` : 'nothing is left behind')
}
process.exit(failed() === 0 ? 0 : 1)

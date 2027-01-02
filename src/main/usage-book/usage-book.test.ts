import { copyFileSync, existsSync, rmSync } from 'node:fs'
import { appendFile, mkdtemp, rename, rm, writeFile, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { bookTotal, type UsageBookAgent, type UsageBookRow } from '#shared/usage-book/usage-book'
import { listClaudeTranscriptFiles } from '../claude-usage/transcript-file-discovery'
import { listCodexSessionFiles } from '../codex-usage/codex-session-file-discovery'
import { listOpenCodeDatabases } from '../opencode-usage/opencode-database-discovery'
import { writeOpenCodeUsageDatabase } from '../opencode-usage/opencode-usage-sqlite-fixture'
import SyncDatabase from '../sqlite/sync-database'
import { UsageBook, type BookOwner } from './usage-book-file'
import { UsageBookFiller, type UsageBookFillRequest } from './usage-book-filler'
import { readUsageBook } from './usage-book-view'

vi.mock('../claude-usage/transcript-file-discovery', () => ({ listClaudeTranscriptFiles: vi.fn() }))
vi.mock('../codex-usage/codex-session-file-discovery', () => ({ listCodexSessionFiles: vi.fn() }))
vi.mock('../opencode-usage/opencode-database-discovery', async (original) => ({
  ...(await original<object>()),
  listOpenCodeDatabases: vi.fn()
}))

let folder: string
let files: string[]
beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), 'bloom-usage-book-'))
  files = []
  for (const list of [listClaudeTranscriptFiles, listCodexSessionFiles, listOpenCodeDatabases]) {
    vi.mocked(list).mockImplementation(async () => files)
  }
})
afterEach(async () => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
  await rm(folder, { recursive: true, force: true })
})

const log = (name: string): string => join(folder, name)
const bookPath = (): string => log('book.sqlite')

async function fill(agent: UsageBookAgent, more: Partial<UsageBookFillRequest> = {}) {
  files = files.filter((path) => existsSync(path))
  const filler = new UsageBookFiller()
  for (;;) {
    const answer = await filler.readNext({
      path: bookPath(),
      agents: [agent],
      claudeProfileDirs: [],
      openCodeDataDirs: [],
      worktrees: [],
      projectNames: [],
      owners: [],
      botNames: {},
      limits: [],
      ...more
    })
    if (!answer.more) {
      return rows()
    }
  }
}

/** Read both ways, from single requests and from the sums per day, which must agree. */
function rows(): UsageBookRow[] {
  const all = readUsageBook(bookPath(), { kind: 'since', since: {}, otherwise: 0 }).rows
  const days = readUsageBook(bookPath(), { kind: 'days', days: 20_000 }).rows
  expect(totalOf(days)).toBe(totalOf(all))
  expect(days.reduce((sum, row) => sum + row.requests, 0)).toBe(
    all.reduce((sum, row) => sum + row.requests, 0)
  )
  return all
}
const totalOf = (list: readonly UsageBookRow[]): number =>
  list.reduce((sum, row) => sum + bookTotal(row), 0)

const claude = (session: string, id: number, output: number, at = '2026-10-09T12:00:00.000Z') =>
  `${JSON.stringify({
    type: 'assistant',
    sessionId: session,
    timestamp: at,
    cwd: '/work/garden',
    requestId: `request-${id}`,
    message: {
      id: `message-${id}`,
      model: 'claude-sonnet-4-6',
      usage: {
        input_tokens: 10,
        output_tokens: output,
        cache_read_input_tokens: 1000,
        cache_creation_input_tokens: 100
      }
    }
  })}\n`

const codexMeta = (id: string) =>
  `${JSON.stringify({ type: 'session_meta', payload: { id, session_id: id, cwd: '/work/garden' } })}\n`
const codexTurn = (turn: string, soFar: number, at: string) => {
  const usage = (input: number) => ({
    input_tokens: input,
    cached_input_tokens: input / 2,
    output_tokens: 10,
    reasoning_output_tokens: 4,
    total_tokens: input + 10
  })
  return [
    { type: 'turn_context', payload: { turn_id: turn, model: 'gpt-5.1-codex' } },
    {
      type: 'event_msg',
      timestamp: at,
      payload: {
        type: 'token_count',
        info: { total_token_usage: usage(soFar), last_token_usage: usage(100) }
      }
    }
  ]
    .map((line) => `${JSON.stringify(line)}\n`)
    .join('')
}

type OpenCodeChat = { session: string; parent?: string; tokens: number[]; provider?: string | null }
function writeOpenCode(path: string, chats: OpenCodeChat[]): void {
  rmSync(path, { force: true })
  const start = Date.UTC(2026, 9, 9, 12)
  writeOpenCodeUsageDatabase(path, {
    generation: 'v1',
    legacySessions: chats.map(({ session, tokens }) => ({
      id: session,
      directory: '/work/garden',
      timeCreated: start,
      tokensInput: tokens.reduce((sum, count) => sum + count, 0)
    })),
    assistantMessages: chats.flatMap(({ session, tokens, provider = 'routerplus' }) =>
      tokens.map((input, index) => ({
        sessionId: session,
        timeCreated: start + index + input,
        rawData: JSON.stringify({
          role: 'assistant',
          modelID: 'glm-5',
          ...(provider === null ? {} : { providerID: provider }),
          tokens: { input, output: 0, reasoning: 0, cache: { read: 0, write: 0 } }
        })
      }))
    )
  })
  const db = new SyncDatabase(path)
  for (const { session, parent } of chats) {
    db.prepare('UPDATE session SET parent_id = ? WHERE id = ?').run(parent ?? null, session)
  }
  db.close()
}

const owner = (agent: UsageBookAgent, session: string, botId: string): BookOwner => ({
  agent,
  session,
  botId,
  items: []
})

it('counts a request once when its log is read again, grows, moves or is copied', async () => {
  files = [log('a.jsonl')]
  await writeFile(log('a.jsonl'), claude('chat', 1, 5) + claude('chat', 1, 50))
  expect(totalOf(await fill('claude'))).toBe(1160)
  await appendFile(log('a.jsonl'), claude('chat', 1, 70) + claude('chat', 2, 1))
  expect(totalOf(await fill('claude'))).toBe(1180 + 1111)
  await rename(log('a.jsonl'), log('moved.jsonl'))
  copyFileSync(log('moved.jsonl'), log('copy.jsonl'))
  files = [log('moved.jsonl'), log('copy.jsonl')]
  expect(totalOf(await fill('claude'))).toBe(1180 + 1111)
})

it('goes on from where it was in a long log that grew, and reads it whole after a rewrite', async () => {
  files = [log('a.jsonl')]
  const turns = (count: number) =>
    Array.from({ length: count }, (_, id) => claude('chat', id, 0)).join('')
  await writeFile(log('a.jsonl'), turns(100))
  await fill('claude')
  await appendFile(log('a.jsonl'), claude('chat', 100, 0))
  expect(totalOf(await fill('claude'))).toBe(101 * 1110)
  await writeFile(log('a.jsonl'), `${'{"type":"summary"}'.padEnd(99)}\n${turns(103)}`)
  expect(totalOf(await fill('claude'))).toBe(103 * 1110)
})

it('leaves a fork its own turns and the first chat the shared ones, in any reading order', async () => {
  const at = '2026-10-09T12:00:00.000Z'
  await writeFile(log('first.jsonl'), codexMeta('first') + codexTurn('t1', 100, at))
  await writeFile(
    log('fork.jsonl'),
    codexMeta('fork') +
      codexMeta('first') +
      codexTurn('t1', 100, '2026-10-10T12:00:00.000Z') +
      codexTurn('t2', 200, '2026-10-10T12:01:00.000Z')
  )
  const owners = [owner('codex', 'first', 'bot-a'), owner('codex', 'fork', 'bot-b')]
  files = [log('fork.jsonl')]
  await fill('codex', { owners })
  files = [log('fork.jsonl'), log('first.jsonl')]
  const found = await fill('codex', { owners })
  expect(found.map((row) => [row.botId, row.day, row.requests, bookTotal(row)]).sort()).toEqual([
    ['bot-a', '2026-10-09', 1, 110],
    ['bot-b', '2026-10-10', 1, 110]
  ])
  expect(found[0]).toMatchObject({ input: 50, cacheRead: 50, output: 10, reasoning: 4 })
})

it('counts a helper of a Claude chat under that chat, next to its copy in the chat itself', async () => {
  files = [log('chat.jsonl'), log('agent-1.jsonl')]
  await writeFile(log('chat.jsonl'), claude('chat', 1, 0) + claude('chat', 2, 0))
  await writeFile(log('agent-1.jsonl'), claude('chat', 2, 0) + claude('chat', 3, 0))
  const found = await fill('claude', { owners: [owner('claude', 'chat', 'bot-a')] })
  expect(found.map((row) => [row.botId, row.requests])).toEqual([['bot-a', 3]])
})

it('counts RouterPlus through OpenCode once, with a backup beside it and a growing chat', async () => {
  const live = log('opencode.db')
  const backup = log('opencode-backup.db')
  files = [live, backup]
  writeOpenCode(live, [{ session: 'lead', tokens: [100] }])
  copyFileSync(live, backup)
  const first = await fill('opencode')
  expect(first).toHaveLength(1)
  expect(first[0]).toMatchObject({ model: 'routerplus/glm-5', requests: 1, input: 100 })
  writeOpenCode(live, [
    { session: 'lead', tokens: [100, 200] },
    { session: 'helper', parent: 'lead', tokens: [50] }
  ])
  const grown = await fill('opencode', { owners: [owner('opencode', 'lead', 'bot-a')] })
  expect(grown.map((row) => [row.botId, row.input, row.requests])).toEqual([['bot-a', 350, 3]])
  await rm(live)
  expect(totalOf(await fill('opencode'))).toBe(totalOf(grown))
})

it('keeps one model at two providers apart, and one without a provider as it was', async () => {
  files = [log('opencode.db')]
  writeOpenCode(log('opencode.db'), [
    { session: 'a', tokens: [100], provider: 'relace' },
    { session: 'b', tokens: [100], provider: 'vercel-token-pass' },
    { session: 'c', tokens: [100], provider: null }
  ])
  const found = await fill('opencode')
  expect(found.map((row) => [row.model, row.requests]).toSorted()).toEqual([
    ['glm-5', 1],
    ['relace/glm-5', 1],
    ['vercel-token-pass/glm-5', 1]
  ])
})

it('keeps what was used when the agent deletes its log', async () => {
  files = [log('a.jsonl')]
  await writeFile(log('a.jsonl'), claude('chat', 1, 0))
  await fill('claude')
  await rm(log('a.jsonl'))
  expect(totalOf(await fill('claude'))).toBe(1110)
})

it('has all or nothing of a log when it stops while writing, and is right after the next read', async () => {
  files = [log('a.jsonl')]
  await writeFile(log('a.jsonl'), claude('chat', 1, 0) + claude('chat', 2, 0))
  const stopped = vi.spyOn(UsageBook.prototype, 'putLog').mockImplementationOnce(() => {
    throw new Error('stopped')
  })
  await expect(fill('claude')).rejects.toThrow('stopped')
  expect(rows()).toEqual([])
  stopped.mockRestore()
  expect(totalOf(await fill('claude'))).toBe(2220)
})

it('puts a time that has not come yet on today, once, and an impossible one on the day of its log', async () => {
  files = [log('a.jsonl')]
  await writeFile(
    log('a.jsonl'),
    claude('chat', 1, 0, '2999-01-01T00:00:00.000Z') + claude('chat', 2, 0, 'yesterday')
  )
  // Written today: the day the test must find, whatever the clock says.
  const today = (await stat(log('a.jsonl'))).birthtime
  const day = [
    today.getFullYear(),
    String(today.getMonth() + 1).padStart(2, '0'),
    String(today.getDate()).padStart(2, '0')
  ].join('-')
  expect((await fill('claude')).map((row) => [row.day, row.requests])).toEqual([[day, 2]])
  await appendFile(log('a.jsonl'), claude('chat', 3, 0))
  expect((await fill('claude')).find((row) => row.day === day)?.requests).toBe(2)
})

it('moves work to the right day when the computer moves to another time zone', async () => {
  files = [log('a.jsonl')]
  await writeFile(log('a.jsonl'), claude('chat', 1, 0, '2026-10-09T23:30:00.000Z'))
  vi.stubEnv('TZ', 'UTC')
  expect((await fill('claude')).map((row) => row.day)).toEqual(['2026-10-09'])
  vi.stubEnv('TZ', 'Asia/Tokyo')
  const moved = await fill('claude')
  expect(moved.map((row) => [row.day, row.requests])).toEqual([['2026-10-10', 1]])
})

it('gives work its item only for the time it was about it, and one that is about two its own row', async () => {
  files = [log('a.jsonl')]
  const at = (minute: number) => new Date(Date.UTC(2026, 9, 9, 12, minute)).toISOString()
  await writeFile(
    log('a.jsonl'),
    [1, 2, 3, 4].map((minute) => claude('chat', minute, 0, at(minute))).join('')
  )
  const from = (minute: number) => Date.parse(at(minute))
  const found = await fill('claude', {
    owners: [
      {
        agent: 'claude',
        session: 'chat',
        botId: 'bot-a',
        items: [
          { from: from(2), to: from(2) + 1, uids: ['item-a'] },
          { from: from(3), to: from(3) + 1, uids: ['item-a', 'item-b'] }
        ]
      }
    ]
  })
  const parts = { null: 2, 'item-a': 1, several: 1 }
  expect(Object.fromEntries(found.map((row) => [row.itemUid, row.requests]))).toEqual(parts)
  // The bot is deleted, and its chat has no new turns.
  const later = await fill('claude', {
    owners: [{ agent: 'claude', session: 'chat', botId: null, items: null }]
  })
  expect(Object.fromEntries(later.map((row) => [row.itemUid, row.requests]))).toEqual(parts)
  expect(new Set(later.map((row) => row.botId))).toEqual(new Set(['bot-a']))
})

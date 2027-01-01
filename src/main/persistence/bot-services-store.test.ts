// A build from before the choice drops it from each record it saves; coming back must not read
// that as "keeps all it has".
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { makeTestBot } from '#shared/bots/core/bot.test-fixture'
import {
  closeTestStores,
  createStore,
  readPersistedState,
  testState,
  writeDataFile
} from './persistence-test-harness'

vi.mock('electron', () => ({
  app: { getPath: () => testState.dir },
  safeStorage: { isEncryptionAvailable: () => false }
}))

const KEY = `own-${'a'.repeat(22)}`
const CHOICE = { levels: { [KEY]: 'ask' as const } }
const NOTHING = { levels: {} }
const without = ({ services: _dropped, ...bot }: ReturnType<typeof makeTestBot>) => bot

beforeEach(() => {
  testState.dir = mkdtempSync(join(tmpdir(), 'bloom-bot-services-'))
})
afterEach(async () => {
  await closeTestStores()
  rmSync(testState.dir, { recursive: true, force: true })
})

it('a choice survives a build that does not know it, and a lost one is nothing', async () => {
  const profile = {
    schemaVersion: 1,
    repos: [],
    worktreeMeta: {},
    settings: {},
    ui: {},
    githubCache: { pr: {}, issue: {} },
    workspaceSession: {},
    botsPermissionDefaultMigrated: true
  }
  const chosen = { ...makeTestBot(), services: CHOICE }
  const none = { ...makeTestBot({ id: 'bot-2', name: 'New', folder: 'new' }), services: NOTHING }
  const older = without(makeTestBot({ id: 'bot-3', name: 'Older', folder: 'older' }))
  writeDataFile({ ...profile, bots: [chosen, none, older] })
  const store = createStore()
  store.saveBot({ ...store.getBots()[0]!, name: 'Renamed' })
  await store.flushAsync()
  await closeTestStores()
  const saved = readPersistedState()
  expect(saved.botServices).toEqual({ 'bot-1': CHOICE, 'bot-2': NOTHING })

  const rolledBack = { ...saved, bots: saved.bots!.map(without) }
  writeDataFile(rolledBack)
  expect(
    createStore()
      .getBots()
      .map(({ services }) => services)
  ).toEqual([CHOICE, NOTHING, undefined])
  await closeTestStores()

  writeDataFile({ ...rolledBack, botServices: { 'bot-1': { levels: 'broken' }, 'bot-2': 7 } })
  expect(
    createStore()
      .getBots()
      .map(({ services }) => services)
  ).toEqual([NOTHING, NOTHING, undefined])
  await closeTestStores()

  writeDataFile({ ...rolledBack, botServices: 'broken' })
  expect(
    createStore()
      .getBots()
      .every(({ services }) => services !== undefined)
  ).toBe(true)
})

import { describe, expect, it } from 'vitest'
import { chatCameFromOutside } from './chat-came-from-outside'
import { noteRunTerminal, provenFree, sameFolder, terminalsForRun } from './pick-panel-terminal'

const NOW = performance.timeOrigin + 1_000
const tab = (tabId: string, environmentId: string | null = null, createdAt = NOW) => ({
  tabId,
  ptyId: `pty-${tabId}`,
  environmentId,
  createdAt
})
const pick = async (
  tabs: ReturnType<typeof tab>[],
  more: { environmentId?: string | null; activeTabId?: string; at?: Record<string, string> } = {}
): Promise<string[]> => {
  const found = await terminalsForRun({
    tabs,
    activeTabId: more.activeTabId ?? null,
    chatKey: 'chat-a',
    environmentId: more.environmentId ?? null,
    folder: '/work/app',
    folderNow: async ({ tabId }) => more.at?.[tabId] ?? '/work/app'
  })
  return found.map(({ tabId }) => tabId)
}

describe('the terminal a command goes to', () => {
  it('never crosses from one computer to another', async () => {
    noteRunTerminal('on-server', { chatKey: 'chat-a', startedIn: '/work/app' })
    const tabs = [tab('on-server', 'env-1'), tab('on-other', 'env-2'), tab('here')]
    expect(await pick(tabs, { environmentId: 'env-1' })).toEqual(['on-server'])
    expect(await pick(tabs)).toEqual(['here'])
  })

  it('takes its own of this chat first, then the open one, never that of another chat', async () => {
    noteRunTerminal('own', { chatKey: 'chat-a', startedIn: null })
    noteRunTerminal('others', { chatKey: 'chat-b', startedIn: null })
    const tabs = [tab('back'), tab('open'), tab('others'), tab('own')]
    expect(await pick(tabs, { activeTabId: 'open' })).toEqual(['own', 'open', 'back'])
  })

  it('leaves one that went to another folder, also its own', async () => {
    noteRunTerminal('linked', { chatKey: 'chat-a', startedIn: '/disk/app' })
    const at = { linked: '/disk/app', gone: '/usr', own: '/work' }
    expect(await pick([tab('linked'), tab('gone'), tab('own')], { at })).toEqual(['linked'])
  })

  it('leaves a terminal from before this window alone: a line can stand half typed in it', async () => {
    const old = tab('old', null, performance.timeOrigin - 1)
    expect(await pick([old])).toEqual([])
  })
})

it('takes only a proven idle shell for free', () => {
  const idle = {
    foregroundProcess: 'zsh',
    hasChildProcesses: false,
    idleShellProven: true as const
  }
  expect(provenFree(idle)).toBe(true)
  expect(provenFree({ ...idle, hasChildProcesses: true })).toBe(false)
  expect(provenFree({ foregroundProcess: 'zsh', hasChildProcesses: false })).toBe(false)
  expect(provenFree(null)).toBe(false)
})

it('knows two spellings of one folder', () => {
  expect(sameFolder('/private/tmp/a', '/tmp/a/')).toBe(true)
  expect(sameFolder('/', '/')).toBe(true)
  expect(sameFolder('/tmp/a', '/tmp/ab')).toBe(false)
  expect(sameFolder('', '')).toBe(false)
})

describe('a chat that came from outside has no Run button', () => {
  const inside = { sessionId: 's', links: undefined, askers: undefined, messages: [{}] }
  const automationRun = { runId: 'r' } as never
  it('reads it from the link, the people and the messages', () => {
    expect(chatCameFromOutside(inside)).toBe(false)
    expect(chatCameFromOutside({ ...inside, askers: [] })).toBe(false)
    expect(chatCameFromOutside({ ...inside, links: [{ sessionId: 'other' }] })).toBe(false)
    expect(chatCameFromOutside({ ...inside, links: [{ sessionId: 's' }] })).toBe(true)
    expect(chatCameFromOutside({ ...inside, askers: [{ id: 'U1' }] })).toBe(true)
    expect(
      chatCameFromOutside({
        ...inside,
        messages: [{}, { asker: { source: 'github', userId: '1' } as never }]
      })
    ).toBe(true)
  })
  it('counts mail and webhooks, not the clock', () => {
    expect(chatCameFromOutside({ ...inside, messages: [{ automationRun }] })).toBe(false)
    const mail = { runId: 'r', event: { source: 'gmail', event: 'mail', occurredAt: 1 } } as never
    expect(chatCameFromOutside({ ...inside, messages: [{ automationRun: mail }] })).toBe(true)
  })
})

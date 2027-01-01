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
  more: { environmentId?: string | null; activeTabId?: string; inFolder?: string[] } = {}
): Promise<string[]> => {
  const found = await terminalsForRun({
    tabs,
    activeTabId: more.activeTabId ?? null,
    chatKey: 'chat-a',
    environmentId: more.environmentId ?? null,
    isChatFolder: async (ptyId) => (more.inFolder ?? []).includes(ptyId)
  })
  return found.map(({ tabId }) => tabId)
}

describe('the terminal a command goes to', () => {
  it('never crosses from one computer to another', async () => {
    noteRunTerminal('on-server', 'chat-a')
    noteRunTerminal('on-other', 'chat-a')
    const tabs = [tab('on-server', 'env-1'), tab('on-other', 'env-2'), tab('here')]
    expect(await pick(tabs, { environmentId: 'env-1', inFolder: ['pty-here'] })).toEqual([
      'on-server'
    ])
    expect(await pick(tabs, { inFolder: ['pty-here', 'pty-on-server'] })).toEqual(['here'])
  })

  it('takes its own of this chat first, then one in the folder, never that of another chat', async () => {
    noteRunTerminal('own', 'chat-a')
    noteRunTerminal('others', 'chat-b')
    const inFolder = ['pty-in-folder', 'pty-others', 'pty-active']
    const tabs = [tab('elsewhere'), tab('in-folder'), tab('active'), tab('others'), tab('own')]
    expect(await pick(tabs, { inFolder, activeTabId: 'active' })).toEqual([
      'own',
      'active',
      'in-folder'
    ])
  })

  it('leaves a terminal from before this window alone: a line can stand half typed in it', async () => {
    const old = tab('old', null, performance.timeOrigin - 1)
    expect(await pick([old], { inFolder: ['pty-old'] })).toEqual([])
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

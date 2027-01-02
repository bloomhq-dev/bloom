import { beforeEach, expect, it, vi } from 'vitest'
import { readServerTeam, serverFollows } from './use-server-teams'

const host = vi.hoisted(() => ({
  settings: {} as Record<string, unknown>,
  written: [] as string[]
}))
vi.mock('@/components/settings/host-scope/host-settings-read', () => ({
  readHostSettings: () => ({
    result: Promise.resolve({ settings: host.settings }),
    release: () => undefined
  })
}))
vi.mock('@/components/agent/picker-catalog/agent-launch-picker-host-reads', () => ({
  readAgentPickerLaunchSupport: () =>
    Promise.resolve({ model: 'claude-opus-5-6', options: { effort: 'medium' } })
}))
vi.mock('@/runtime/agent-launch-settings/agent-launch-settings-transport', () => ({
  hostSupportsLaunchChoices: () => Promise.resolve(true),
  readHostAgentLaunchSettings: () => Promise.resolve(null),
  mutateHostAgentLaunchSettings: () => Promise.resolve(host.written.push('launch'))
}))
vi.mock('@/runtime/rpc/calls/runtime-rpc-call', () => ({
  callRuntimeRpc: (_target: unknown, method: string) => Promise.resolve(host.written.push(method))
}))

const START = { agent: 'claude', model: 'claude-opus-5-6', effort: 'medium' }
const read = () => readServerTeam('north-2', [['claude', 'id:home']])

beforeEach(() => {
  host.settings = {}
  host.written = []
})

// A server that follows is written to when the person picks: an older one must never count as one.
it('leaves a server from before this choice alone', async () => {
  host.settings = { hostSettingWrites: ['defaultTuiAgent'] }
  const team = await read()
  expect(team.roles).toBeNull()
  expect(serverFollows(team, START, {})).toEqual({ start: true, roles: false })
})

it('tells a server that follows from one with a choice of its own, and writes to neither', async () => {
  host.settings = { hostSettingWrites: ['teamRoles'], teamRoles: {} }
  expect(serverFollows(await read(), START, {})).toEqual({ start: true, roles: true })
  host.settings = { hostSettingWrites: ['teamRoles'], teamRoles: { workers: { step: 'light' } } }
  expect(serverFollows(await read(), { ...START, effort: 'high' }, {})).toEqual({
    start: false,
    roles: false
  })
  expect(host.written).toEqual([])
})

it('follows with what its version can keep, so a later choice still goes along', async () => {
  const roles = { context: { 'claude-opus-5-6': 200_000 } }
  host.settings = { hostSettingWrites: ['teamRoles'], teamRoles: {} }
  expect(serverFollows(await read(), START, roles).roles).toBe(true)
  host.settings = { hostSettingWrites: ['teamRoles', 'teamRoles.context'], teamRoles: {} }
  expect(serverFollows(await read(), START, roles).roles).toBe(false)
})

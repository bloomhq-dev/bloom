// What a machine says of a refused token crosses three programs in words. Read wrong, a good token is called bad
// after any limit or outage, or a bad one is never noticed.
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { OrcaRuntimeService } from '../runtime/orca-runtime'
import { ClaudeSignIns, saysSignInRefused } from './claude-sign-ins'
import { readCloudSettings, type CloudSettings } from './cloud-settings'

it.each([
  ['Failed to authenticate. API Error: 401 Invalid bearer token', true],
  ['API Error: 401 {"type":"error","error":{"type":"authentication_error"}}', true],
  ['OAuth token revoked · Please run /login', true],
  ['Not logged in · Please run /login', false],
  ['API Error: 529 {"error":{"type":"overloaded_error"}}', false],
  ['API Error: 401 {"error":{"code":"upstream_error"}}', false],
  ['API Error: 403 Request not allowed', false],
  ["You've hit your limit · resets 3pm", false],
  ['', false]
])('reads %j', (text, refused) => {
  expect(saysSignInRefused(text)).toBe(refused)
})

const NOW = 1_800_000_000_000
let folder = ''
let settings: CloudSettings
let asked = 0
beforeEach(async () => {
  asked = 0
  vi.useFakeTimers({ toFake: ['Date'], now: NOW })
  folder = await mkdtemp(join(tmpdir(), 'sign-ins-'))
  settings = await readCloudSettings(folder)
  await settings.setProvider('instabox', {
    ...settings.of('instabox'),
    secrets: ['CLAUDE_CODE_OAUTH_TOKEN']
  })
})
afterEach(async () => {
  vi.useRealTimers()
  await rm(folder, { recursive: true, force: true })
})

/** A chat of a machine: the 401 of a token from outside is kept there as a failed answer, not as signed out. */
const history = {
  ok: true,
  page: {
    items: [
      { body: { kind: 'message', text: 'Go' } },
      {
        body: {
          kind: 'status',
          failure: {
            kind: 'providerResponseFailed',
            detail: { text: 'API Error: 401', audience: 'person' }
          }
        }
      },
      { body: { kind: 'status', failure: { kind: 'providerRetrying' } } }
    ]
  }
}
const runtime = {
  parts: {
    orchestration: {
      callOrchestrationWorkerServer: async () => {
        asked++
        return history
      }
    }
  }
}
const row = (outcome: 'success' | 'failure', stateStartedAt: number) => [
  {
    status: 'done',
    agents: [
      {
        agentType: 'codex',
        mainAgent: { state: 'done', outcome: 'failure', stateStartedAt: 9e15 }
      },
      {
        agentType: 'claude',
        orcaSessionId: 's',
        mainAgent: { state: 'done', outcome, stateStartedAt }
      }
    ]
  }
]

it('keeps a refusal until a new token or a turn that went well, and never brings an old one back', async () => {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: only this one call is used.
  const signIns = new ClaudeSignIns(runtime as unknown as OrcaRuntimeService, settings)
  const refused = (): boolean => settings.of('instabox').claudeSignIn?.failed === true
  const old = row('failure', 1_000)
  expect(await signIns.look('instabox', 'one', old)).toBe(true)
  expect(await signIns.look('instabox', 'one', old)).toBe(false)
  expect([refused(), asked]).toEqual([true, 1])

  await signIns.replaced('instabox')
  await signIns.look('instabox', 'two', old)
  expect([refused(), asked]).toEqual([false, 1])

  const later = NOW + 60_000
  await signIns.look('instabox', 'one', row('failure', later))
  expect(refused()).toBe(true)
  await signIns.look('instabox', 'two', row('success', later + 1))
  await signIns.look('instabox', 'one', row('failure', later))
  expect(refused()).toBe(false)
})

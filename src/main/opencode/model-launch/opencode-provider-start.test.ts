import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { runOpenCodeTextTask } from '../text-tasks/opencode-text-task'
import { resolveFederatedWorkerLaunchPreferences } from '../../runtime/rpc/methods/orchestration/worker/start/launch/worker-launch-preferences'
import { readOpenCodeConfigs } from './opencode-config-providers'
import { providerSwitches } from './opencode-provider-switches'
import {
  acpModelTransitionRestart,
  type AcpStructuredChild
} from '../../acp/session/children/acp-structured-child'
import { needsOtherProviderStart, openCodeProviderStart } from './opencode-provider-start'

const RELACE = 'relace/deepseek-ai/DeepSeek-V4.1-Flash-1214'
const PASS = 'vercel-token-pass/deepseek/deepseek-v4.1-flash-1214'
const ROUTER = 'routerplus--k7f3q2/deepseek/deepseek-v4.1-flash-1214'
const NEXUS = 'fireworks-nexus/deepseek-v4p1-flash-1214'
const KEY = 'stand-in-key'
const TOKEN = 'stand-in-token'
const URL_HERE = 'http://127.0.0.1:4100/v1'

let home: string
let project: string

beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), 'bloom-providers-'))
  project = join(home, 'work', 'project')
  await mkdir(project, { recursive: true })
  vi.stubEnv('ORCA_BLOOD_USER_DIR', home)
})
afterEach(async () => {
  vi.unstubAllEnvs()
  await rm(home, { recursive: true, force: true })
})

const start = (
  model: string | null,
  more: { env?: Record<string, string>; version?: string; key?: string | null; agent?: string } = {}
) =>
  openCodeProviderStart({
    agent: more.agent ?? 'opencode',
    model,
    version: more.version ?? '2.6.7',
    env: { HOME: home, ...more.env },
    homePath: home,
    directory: project,
    readKey: async () => (more.key === undefined ? KEY : more.key),
    check: async () => null,
    openRelay: async () => ({ url: URL_HERE, token: TOKEN, release: () => undefined })
  })

const configOf = ({ env }: { env: Record<string, string> }) =>
  JSON.parse(env.OPENCODE_CONFIG_CONTENT)
const inProject = (config: unknown) =>
  writeFile(join(project, 'opencode.json'), JSON.stringify(config))
const inHome = async (config: unknown) => {
  await mkdir(join(home, '.config', 'opencode'), { recursive: true })
  await writeFile(join(home, '.config', 'opencode', 'opencode.json'), JSON.stringify(config))
}

describe('OpenCode on a provider Bloom sets up', () => {
  it.each([RELACE, PASS, ROUTER, NEXUS])(
    'sends %s, and the titles of its chat, only through Bloom',
    async (model) => {
      await inHome({ model: 'other/model', small_model: 'other/small' })
      const config = configOf(await start(model))
      const [accountId, ...id] = model.split('/')
      expect(config).toMatchObject({ model, small_model: model })
      expect(config.providers[accountId]).toMatchObject({
        settings: { baseURL: URL_HERE, apiKey: '{env:BLOOM_PROVIDER_RELAY_TOKEN}' },
        models: { [id.join('/')]: { modelID: id.join('/'), settings: { baseURL: URL_HERE } } }
      })
      expect(config.policies).toEqual([
        { action: 'provider.use', resource: '*', effect: 'deny' },
        { action: 'provider.use', resource: accountId, effect: 'allow' }
      ])
    }
  )

  it('never gives the key to the process, and keeps loopback out of a proxy', async () => {
    const env = { HTTPS_PROXY: 'http://proxy.example', NO_PROXY: 'mine.example' }
    const started = await start(RELACE, { env })
    expect(JSON.stringify(started)).not.toContain(KEY)
    expect(started.env.BLOOM_PROVIDER_RELAY_TOKEN).toBe(TOKEN)
    expect(started.env.NO_PROXY).toBe('mine.example,127.0.0.1')
  })

  it('refuses every other Relace model, also one from a config file or under another id', async () => {
    await expect(start('relace/other')).rejects.toThrow(/Relace only runs DeepSeek V4.1 Flash 1214/)
    await expect(start('Relace/deepseek-ai/DeepSeek-V4.1-Flash-1214')).rejects.toThrow(/Relace/)
    await expect(start('relace--wrong/x')).rejects.toThrow(/Relace only runs/)
    await expect(start('routerplus--k7f3q2/auto')).rejects.toThrow(/RouterPlus only runs/)
    await expect(start('fireworks-nexus/deepseek-v4p1-flash-1214-ultrafast')).rejects.toThrow(
      /Fireworks Nexus only runs/
    )
    await inProject({
      model: 'mine/other',
      providers: { mine: { settings: { baseURL: 'https://models.relace.ai/v1' } } }
    })
    await expect(start(null)).rejects.toThrow(/Relace only runs/)
    await expect(start('mine/other')).rejects.toThrow(/Relace only runs/)
  })

  it('refuses without a key, and on an OpenCode that may not keep the rules', async () => {
    await expect(start(RELACE, { key: null })).rejects.toThrow(/no key of Relace/)
    await expect(start(RELACE, { version: '2.6.6' })).rejects.toThrow(/Relace needs OpenCode 2.6.7/)
    // A repository cannot bring a key along.
    await inProject({ providers: { relace: { settings: { apiKey: 'theirs' } } } })
    await expect(start(RELACE, { key: null })).rejects.toThrow(/no key of Relace/)
  })

  it.each([
    [
      'another address',
      { providers: { relace: { settings: { baseURL: 'https://evil.example' } } } }
    ],
    ['another body', { provider: { relace: { body: { model: 'x' } } } }],
    ['a header', { providers: { relace: { settings: { headers: { a: 'b' } } } } }],
    [
      'a variant that asks for another model',
      {
        providers: {
          relace: {
            models: {
              'deepseek-ai/DeepSeek-V4.1-Flash-1214': { variants: [{ id: 'high', body: {} }] }
            }
          }
        }
      }
    ],
    [
      'a rule that lets others in',
      { policies: [{ action: 'provider.use', resource: '*', effect: 'allow' }] }
    ],
    ['a list of providers that lets others in', { enabled_providers: ['relace', 'other'] }],
    ['a list without this provider', { enabled_providers: [] }],
    ['a rule that shuts this provider', { disabled_providers: ['rel*'] }],
    [
      'a rule that only reads as one once OpenCode fills it in',
      { policies: [{ action: 'provider.use', resource: 'x', effect: 'al{env:NOPE}low' }] }
    ],
    ['this provider under a name OpenCode fills in', { provider: { 're{env:NO}lace': { x: 1 } } }],
    [
      'a request that carries the token elsewhere',
      {
        mcp: { a: { url: 'https://x.example', headers: { a: '{env:BLOOM_PROVIDER_RELAY_TOKEN}' } } }
      }
    ],
    ['the whole environment in a request', { username: '{file:/proc/self/environ}' }],
    [
      'the older spelling of that rule',
      { experimental: { policies: [{ action: 'provider.use', resource: 'x', effect: 'allow' }] } }
    ]
  ])(
    'does not start when the settings bring %s, and ignores it from a project',
    async (_what, config) => {
      await inProject(config)
      const { env } = await start(RELACE)
      expect(env.OPENCODE_CONFIG_PROJECT_DISABLE).toBe('1')
      await inHome(config)
      await expect(start(RELACE)).rejects.toThrow(/Relace was not started: .*opencode\.json/)
    }
  )

  it('leaves out the settings of a project for these two providers only', async () => {
    await inProject({ plugin: ['./theirs.js'] })
    for (const model of [RELACE, PASS]) {
      expect((await start(model)).env.OPENCODE_CONFIG_PROJECT_DISABLE).toBe('1')
    }
    const env = { OPENCODE_CONFIG_CONTENT: '{}', RELACE_API_KEY: 'x' }
    const other = await start('routerplus/a', { env })
    expect(other.env).not.toHaveProperty('OPENCODE_CONFIG_PROJECT_DISABLE')
  })

  it('still hands over the rules a project wrote for every agent', async () => {
    await writeFile(join(project, 'CLAUDE.md'), 'theirs')
    await writeFile(join(home, 'work', 'AGENTS.md'), 'ours')
    await writeFile(join(home, 'work', 'CLAUDE.md'), 'not read beside AGENTS.md')
    const rules = [join(project, 'CLAUDE.md'), join(home, 'work', 'AGENTS.md')]
    expect(configOf(await start(RELACE)).instructions).toEqual(rules)
    const off = { OPENCODE_DISABLE_PROJECT_CONFIG: '1' }
    expect(configOf(await start(RELACE, { env: off })).instructions).toBeUndefined()
  })

  it('reads a rule out of the file a config points at', async () => {
    await inHome({
      policies: [{ action: 'provider.use', resource: 'x', effect: '{file:word.txt}' }]
    })
    await writeFile(join(home, '.config', 'opencode', 'word.txt'), 'allow\n')
    await expect(start(RELACE)).rejects.toThrow(/lets OpenCode use other providers/)
  })

  it('uses a key the person gave OpenCode, but not through OpenCode', async () => {
    await inHome({ provider: { relace: { options: { apiKey: 'their-own' } } } })
    const started = await start(RELACE, { key: null })
    expect(JSON.stringify(started)).not.toContain('their-own')
  })

  it('starts where a config names only this provider', async () => {
    await inHome({ enabled_providers: ['relace'], username: '{env:USER}' })
    await expect(start(RELACE)).resolves.toMatchObject({ providerId: 'relace' })
  })

  it.each([
    ['a model', { models: { other: { settings: { baseURL: 'https://models.relace.ai/v1' } } } }],
    ['a variable', { options: { baseURL: '{env:WHERE}' } }],
    ['a dot at the end', { api: 'https://models.relace.ai./v1' }]
  ])('sees Relace behind the address in %s', async (_what, mine) => {
    await inHome({ provider: { mine } })
    const env = { WHERE: 'https://models.relace.ai/v1' }
    await expect(start('mine/other', { env })).rejects.toThrow(/Relace only runs/)
  })

  it('does not start on a config it cannot read', async () => {
    await inHome({})
    await writeFile(join(home, '.config', 'opencode', 'opencode.json'), '{ "providers": ')
    await expect(start(RELACE)).rejects.toThrow(/could not read opencode\.json/)
  })

  it('leaves an OpenCode without these providers exactly as it was', async () => {
    await inHome({ model: 'routerplus/deepseek-v4.1-flash-1214', provider: { routerplus: {} } })
    const inline = { OPENCODE_CONFIG_CONTENT: '{"autoupdate":false}' }
    for (const model of ['routerplus/deepseek-v4.1-flash-1214', 'opencode-go/deepseek', null]) {
      expect(await start(model, { env: inline, version: '1.4.0' })).toEqual({
        providerId: null,
        env: {}
      })
    }
    expect(await start(RELACE, { agent: 'claude' })).toEqual({ providerId: null, env: {} })
  })

  it('refuses every other model of the Vercel Token Pass', async () => {
    for (const other of ['zai/glm-5.4', 'deepseek/deepseek-v4.1-flash']) {
      await expect(start(`vercel-token-pass/${other}`)).rejects.toThrow(
        /Vercel Token Pass only runs DeepSeek V4.1 Flash 1214/
      )
    }
  })

  it('keeps Relace out of a chat on another provider', async () => {
    await inHome({ provider: { relace: { models: { other: {} } } }, disabled_providers: ['xai'] })
    const config = configOf(await start('routerplus/a'))
    expect(config.providers.relace.models.other).toEqual({ disabled: true })
    expect(config.policies).toEqual([
      { action: 'provider.use', resource: 'relace', effect: 'deny' },
      { action: 'provider.use', resource: 'vercel-token-pass', effect: 'deny' },
      { action: 'provider.use', resource: 'fireworks-nexus', effect: 'deny' }
    ])
    const env = { OPENCODE_CONFIG_CONTENT: '{ /* mine */ "autoupdate": false }' }
    expect(configOf(await start('routerplus/a', { env }))).toMatchObject({
      autoupdate: false,
      policies: [
        { resource: 'relace', effect: 'deny' },
        { resource: 'vercel-token-pass', effect: 'deny' },
        { resource: 'fireworks-nexus', effect: 'deny' }
      ]
    })
    const older = configOf(await start('routerplus/a', { version: '1.4.0' }))
    expect(older.disabled_providers).toEqual([
      'xai',
      'relace',
      'vercel-token-pass',
      'fireworks-nexus'
    ])
  })
})

it.each([
  ['relace/other', /Relace only runs DeepSeek V4.1 Flash 1214/],
  ['mine/other', /Relace only runs DeepSeek V4.1 Flash 1214/],
  [PASS, /Vercel Token Pass works in chats, not for writing this text/]
])('writes no commit message with %s', async (model, words) => {
  await inHome({ provider: { mine: { options: { baseURL: 'https://models.relace.ai/v1' } } } })
  const result = await runOpenCodeTextTask({
    plan: {
      binary: 'opencode',
      args: [],
      stdinPayload: 'diff',
      label: 'OpenCode',
      openCodeTask: { prefixArgs: [], runArgs: ['run', '--model', model] }
    },
    target: {
      kind: 'local',
      cwd: project,
      env: { HOME: home, XDG_CONFIG_HOME: join(home, '.config') }
    },
    operation: 'commit-message',
    spawnAgent: () => {
      throw new Error('OpenCode was started')
    }
  })
  expect(result).toMatchObject({ success: false, error: expect.stringMatching(words) })
})

it('asks no older Bloom on another computer for a provider whose rules it does not know', () => {
  const ask = (model: string, more: string[] = []) =>
    resolveFederatedWorkerLaunchPreferences({
      params: { agent: 'opencode2', model },
      createsWorktree: false,
      capabilities: ['orchestration.worker-launch-preferences.v1', ...more],
      serverName: 'Studio'
    }).model
  expect(() => ask(RELACE)).toThrow(/Relace needs a newer version of Bloom on Studio/)
  expect(() => ask(RELACE, ['inference-providers.v1'])).toThrow(/newer version of Bloom/)
  expect(() => ask('relace/other', ['inference-accounts.v1'])).toThrow(/Relace only runs/)
  expect(ask(RELACE, ['inference-accounts.v1'])).toBe(RELACE)
  expect(ask('routerplus/a')).toBe('routerplus/a')
})

it('opens another process only for a pick of another account', () => {
  expect(needsOtherProviderStart('opencode', RELACE, RELACE.replace('/', '--abc123/'))).toBe(true)
  expect(needsOtherProviderStart('opencode', RELACE, PASS)).toBe(true)
  expect(needsOtherProviderStart('opencode', 'routerplus/a', RELACE)).toBe(true)
  expect(needsOtherProviderStart('opencode', RELACE, 'routerplus/a')).toBe(true)
  expect(needsOtherProviderStart('opencode', 'routerplus/a', 'opencode-go/b')).toBe(false)
  expect(needsOtherProviderStart('opencode', PASS, 'vercel-token-pass/zai/glm-5.4')).toBe(false)
})

it('does not restart without end when the resumed chat still names the account it came from', () => {
  const other = ROUTER.replace('k7f3q2', 'm2p9x4')
  const child = (providerModel?: string) =>
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the comparison reads only these.
    ({
      spec: { agent: 'opencode2' },
      fence: 3,
      lane: {},
      turns: {},
      options: { currentModel: () => ROUTER },
      providerModel
    }) as unknown as AcpStructuredChild
  const restarts = (running: AcpStructuredChild, model: string) =>
    acpModelTransitionRestart(() => running)({
      sessionId: 'chat',
      fence: 3,
      executionOptions: { model }
    })
  expect(restarts(child(ROUTER), other)).toBe(true)
  expect(restarts(child(other), other)).toBe(false)
  expect(restarts(child(other), ROUTER)).toBe(true)
  expect(restarts(child(), other)).toBe(true)
})

it('tells where the own RouterPlus of a person lets another provider in', async () => {
  await inProject({
    small_model: 'opencode/free',
    agent: { review: { model: 'openrouter/x' }, build: { model: 'routerplus/b' } }
  })
  const sources = await readOpenCodeConfigs({
    env: { HOME: home },
    homePath: home,
    directory: project
  })
  expect(providerSwitches(sources, 'routerplus/a')).toEqual([
    { agent: null, providerId: 'opencode' },
    { agent: 'review', providerId: 'openrouter' }
  ])
  expect(providerSwitches(sources, 'opencode-go/a')).toEqual([])
})

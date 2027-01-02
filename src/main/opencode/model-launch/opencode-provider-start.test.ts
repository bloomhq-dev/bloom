import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { needsOtherProviderStart, openCodeProviderStart } from './opencode-provider-start'

const RELACE = 'relace/deepseek-ai/DeepSeek-V4.1-Flash-1214'
const PASS = 'vercel-token-pass/deepseek/deepseek-v4.1-flash-1214'
const KEY = 'stand-in-key'

let home: string
let project: string

beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), 'bloom-providers-'))
  project = join(home, 'work', 'project')
  await mkdir(project, { recursive: true })
})
afterEach(() => rm(home, { recursive: true, force: true }))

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
    readKey: async () => (more.key === undefined ? KEY : more.key)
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
  it('pins the Token Pass in every request and lets no other provider answer', async () => {
    const config = configOf(await start(PASS))
    const provider = config.providers['vercel-token-pass']
    const only = { providerOptions: { gateway: { only: ['token-pass'] } } }
    expect(config.model).toBe(PASS)
    expect(provider.body).toEqual(only)
    expect(provider.models['deepseek/deepseek-v4.1-flash-1214']).toMatchObject({
      modelID: 'deepseek/deepseek-v4.1-flash-1214',
      body: { ...only, model: 'deepseek/deepseek-v4.1-flash-1214' },
      settings: { baseURL: 'https://ai-gateway.vercel.sh/v1' }
    })
    expect(config.policies).toEqual([
      { action: 'provider.use', resource: '*', effect: 'deny' },
      { action: 'provider.use', resource: 'vercel-token-pass', effect: 'allow' }
    ])
  })

  it('gives the key to the process alone: the config names only its variable', async () => {
    const { env } = await start(RELACE)
    expect(env.BLOOM_PROVIDER_KEY_RELACE).toBe(KEY)
    expect(env.OPENCODE_CONFIG_CONTENT).not.toContain(KEY)
    expect(configOf({ env }).providers.relace.settings).toEqual({
      baseURL: 'https://models.relace.ai/v1',
      apiKey: '{env:BLOOM_PROVIDER_KEY_RELACE}'
    })
  })

  it('refuses every other Relace model, also one from a config file or under another id', async () => {
    await expect(start('relace/other')).rejects.toThrow(/Relace only runs DeepSeek V4.1 Flash 1214/)
    await expect(start('Relace/deepseek-ai/DeepSeek-V4.1-Flash-1214')).rejects.toThrow(/Relace/)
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
    [
      'the older spelling of that rule',
      { experimental: { policies: [{ action: 'provider.use', resource: 'x', effect: 'allow' }] } }
    ]
  ])('does not start when a project brings %s', async (_what, config) => {
    await inProject(config)
    await expect(start(RELACE)).rejects.toThrow(/Relace was not started: opencode\.json/)
  })

  it('does not start on a config it cannot read', async () => {
    await writeFile(join(project, 'opencode.json'), '{ "providers": ')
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
      { action: 'provider.use', resource: 'vercel-token-pass', effect: 'deny' }
    ])
    const older = configOf(await start('routerplus/a', { version: '1.4.0' }))
    expect(older.disabled_providers).toEqual(['xai', 'relace', 'vercel-token-pass'])
  })
})

it('opens another process only for a pick of another provider', () => {
  expect(needsOtherProviderStart('opencode', RELACE, PASS)).toBe(true)
  expect(needsOtherProviderStart('opencode', 'routerplus/a', RELACE)).toBe(true)
  expect(needsOtherProviderStart('opencode', RELACE, 'routerplus/a')).toBe(true)
  expect(needsOtherProviderStart('opencode', 'routerplus/a', 'opencode-go/b')).toBe(false)
  expect(needsOtherProviderStart('opencode', PASS, 'vercel-token-pass/zai/glm-5.4')).toBe(false)
})

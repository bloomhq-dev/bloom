import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readRouterPlusKeySources, readRouterPlusProviderIds } from './routerplus-opencode-accounts'

vi.mock('../../../shell-environment/login-shell-environment', () => ({
  resolveLoginShellEnvironment: async () => ({ FROM_SHELL: 'tm_vk_shell' })
}))

let homeDirectory = ''
const put = async (path: string, text: string): Promise<void> => {
  const file = join(homeDirectory, path)
  await mkdir(dirname(file), { recursive: true })
  await writeFile(file, text)
}
const config = (provider: unknown, more: object = {}): Promise<void> =>
  put('.config/opencode/opencode.json', JSON.stringify({ provider, ...more }))
const routerPlus = (apiKey?: string, more: object = {}) => ({
  options: { baseURL: 'https://api.routerplus.com/v1', ...(apiKey ? { apiKey } : {}) },
  ...more
})
const read = (environment: NodeJS.ProcessEnv = {}) =>
  readRouterPlusKeySources({ environment, homeDirectory })

beforeEach(async () => {
  homeDirectory = await mkdtemp(join(tmpdir(), 'routerplus-keys-'))
})
afterEach(() => rm(homeDirectory, { recursive: true, force: true }))

// Guards where a key may go: only an address of RouterPlus makes an entry RouterPlus's.
describe('readRouterPlusKeySources', () => {
  it('finds only the entries that point at RouterPlus itself', async () => {
    await config({
      'opencode-go': { options: { apiKey: 'go-key' } },
      opencode: {},
      routerplus: routerPlus('tm_vk_one'),
      lookalike: { options: { baseURL: 'https://api.routerplus.com.evil.example', apiKey: 'a' } },
      plain: { options: { baseURL: 'http://api.routerplus.com/v1', apiKey: 'b' } }
    })
    expect(await read()).toEqual([{ providerId: 'routerplus', model: null, apiKey: 'tm_vk_one' }])
  })

  it('follows a file next to the settings, one under home, and variables', async () => {
    await put('.config/opencode/keys/near.txt', 'tm_vk_near\n')
    await put('secrets/home.txt', 'tm_vk_home')
    await config({
      near: routerPlus('{file:./keys/near.txt}'),
      home: routerPlus('{file:~/secrets/home.txt}'),
      own: routerPlus('{env:FROM_HERE}'),
      shell: routerPlus(undefined, { env: ['FROM_SHELL'] })
    })
    expect((await read({ FROM_HERE: 'tm_vk_env' })).map(({ apiKey }) => apiKey)).toEqual([
      'tm_vk_near',
      'tm_vk_home',
      'tm_vk_env',
      'tm_vk_shell'
    ])
  })

  it('takes the key of a sign-in in OpenCode, and says so when there is none', async () => {
    await config({ signedIn: routerPlus(), missing: routerPlus('{file:gone.txt}') })
    await put(
      '.local/share/opencode/auth.json',
      JSON.stringify({ signedIn: { type: 'api', key: 'tm_vk_signed' } })
    )
    expect((await read()).map(({ apiKey }) => apiKey)).toEqual(['tm_vk_signed', null])
  })

  it('counts one key under two names once, the default model first', async () => {
    await config(
      {
        second: routerPlus('tm_vk_two', { whitelist: ['maker/listed'] }),
        twice: routerPlus('tm_vk_two'),
        main: routerPlus('tm_vk_one'),
        off: routerPlus('tm_vk_off')
      },
      { model: 'main/maker/some-model', disabled_providers: ['off'] }
    )
    expect(await read()).toEqual([
      { providerId: 'main', model: 'maker/some-model', apiKey: 'tm_vk_one' },
      { providerId: 'second', model: 'maker/listed', apiKey: 'tm_vk_two' }
    ])
  })

  it('reads nothing from broken settings', async () => {
    await put('.config/opencode/opencode.json', '{ "provider": ')
    expect(await readRouterPlusProviderIds({ environment: {}, homeDirectory })).toEqual([])
  })
})

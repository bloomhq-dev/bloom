import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import {
  _resetSecretStoreForTests,
  setSecretStore,
  type SecretSealing
} from '#shared/secure-storage/secret-store'
import {
  forgetProviderKey,
  keptAccounts,
  nameAccount,
  providerKeysStatus,
  readProviderKey,
  saveProviderKey
} from './provider-key-store'

const KEY = 'stand-in-key'
let folder: string

const sealWith = (sealing: SecretSealing) =>
  setSecretStore({
    isEncryptionAvailable: () => true,
    encryptString: (text) => Buffer.from(text, 'utf8'),
    decryptString: (sealed) => sealed.toString('utf8'),
    describeProtectionGap: () => null,
    describeSealing: () => sealing
  })

beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), 'bloom-provider-keys-'))
  vi.stubEnv('ORCA_BLOOD_USER_DIR', folder)
})
afterEach(async () => {
  vi.unstubAllEnvs()
  _resetSecretStoreForTests()
  await rm(folder, { recursive: true, force: true })
})

it('keeps no key where the seal is one everyone can open', async () => {
  sealWith({ kind: 'none', reason: 'basic_text' })
  await expect(saveProviderKey('relace', KEY)).rejects.toThrow(/cannot keep a key safely/)
  expect(await readdir(folder)).toEqual([])
  expect((await providerKeysStatus()).canSeal).toBe(false)
})

it('keeps the key from before the accounts, and gives each account its own', async () => {
  sealWith({ kind: 'os-keychain' })
  await saveProviderKey('fireworks-nexus', KEY)
  await saveProviderKey('fireworks-nexus--abc123', 'second-key')
  await nameAccount('fireworks-nexus--abc123', 'Work')
  expect(await readdir(folder)).toContain('inference-provider-fireworks-nexus.enc')
  expect(await readProviderKey('fireworks-nexus')).toBe(KEY)
  expect(await readProviderKey('fireworks-nexus--abc123')).toBe('second-key')
  await forgetProviderKey('fireworks-nexus--abc123')
  expect(await keptAccounts()).toEqual([
    { accountId: 'fireworks-nexus', providerId: 'fireworks-nexus', name: 'Main', key: 'saved' },
    {
      accountId: 'fireworks-nexus--abc123',
      providerId: 'fireworks-nexus',
      name: 'Work',
      key: 'none'
    }
  ])
})

it('makes no file for a name it did not make, and never takes the own RouterPlus', async () => {
  sealWith({ kind: 'os-keychain' })
  for (const id of ['relace--../../x', 'routerplus', 'openrouter', 'relace--abc123--abc123']) {
    await expect(saveProviderKey(id, KEY)).rejects.toThrow(/keeps no key/)
  }
  expect(await readdir(folder)).toEqual([])
})

it('shows a key whose name was never written, so it can be taken away', async () => {
  sealWith({ kind: 'os-keychain' })
  await saveProviderKey('routerplus--abc123', KEY)
  expect(await keptAccounts()).toMatchObject([{ accountId: 'routerplus--abc123', key: 'saved' }])
  await writeFile(join(folder, 'inference-provider-accounts.json'), '{"names":')
  expect(await keptAccounts()).toMatchObject([{ accountId: 'routerplus--abc123', key: 'saved' }])
})

it('shows after a restart what was left, until the provider is asked again or has another key', async () => {
  sealWith({ kind: 'os-keychain' })
  const id = 'routerplus--abc123'
  await saveProviderKey(id, KEY)
  const asked: string[] = []
  let answer = (): Response => Response.json({ data: { limit_remaining: 12.5, limit: 20 } })
  const ask = async (url: string) => {
    asked.push(url)
    return url.endsWith('/key')
      ? answer()
      : Response.json({ data: [{ id: 'deepseek/deepseek-v4.1-flash-1214' }] })
  }
  /** A new start knows only what is in the files. */
  const start = async () => {
    vi.resetModules()
    const check = await import('./checks/provider-check')
    const { accountsUsage } = await import('./provider-account-usage')
    const left = async () => (await accountsUsage({ kind: 'days', days: 1 }))[0].limits
    return { check: () => check.checkDueAccounts(ask), left }
  }
  const before = await start()
  await before.check()
  const first = await before.left()
  expect(first?.limits).toEqual([{ left: 12.5, of: 20, unit: 'usd', resetsAt: null }])
  await before.check()
  expect(asked).toEqual([
    'https://api.routerplus.com/v1/key',
    'https://api.routerplus.com/v1/models'
  ])

  answer = () => new Response('', { status: 503 })
  const away = await start()
  expect(await away.left()).toEqual(first)
  await away.check()
  expect(await away.left()).toEqual(first)

  answer = () => Response.json({ data: { limit_remaining: 11, limit: 20 } })
  const again = await start()
  await again.check()
  expect((await again.left())?.limits[0].left).toBe(11)

  await saveProviderKey(id, 'another-key')
  expect(await (await start()).left()).toBeNull()
})

// Only an equal key proves that two RouterPlus rows are one account, and no key may leave.
it('names the OpenCode setup of an account only where both use the very same key', async () => {
  sealWith({ kind: 'os-keychain' })
  await saveProviderKey('routerplus--abc123', KEY)
  await saveProviderKey('routerplus--def456', 'another-key')
  const { accountsUsage } = await import('./provider-account-usage')
  const accounts = await accountsUsage({ kind: 'days', days: 1 }, 0, async () => [
    { providerId: 'routerplus', apiKey: KEY }
  ])
  expect(
    Object.fromEntries(accounts.map(({ accountId, sameKeyAs }) => [accountId, sameKeyAs ?? null]))
  ).toEqual({ 'routerplus--abc123': 'routerplus', 'routerplus--def456': null })
  expect(JSON.stringify(accounts)).not.toContain(KEY)
})

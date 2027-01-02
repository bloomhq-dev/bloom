import { mkdtemp, readdir, rm } from 'node:fs/promises'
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
  sealWith({ kind: 'sealed' })
  await saveProviderKey('relace', KEY)
  await saveProviderKey('relace--abc123', 'second-key')
  await nameAccount('relace--abc123', 'Work')
  expect(await readdir(folder)).toContain('inference-provider-relace.enc')
  expect(await readProviderKey('relace')).toBe(KEY)
  expect(await readProviderKey('relace--abc123')).toBe('second-key')
  await forgetProviderKey('relace--abc123')
  expect(await keptAccounts()).toEqual([
    { accountId: 'relace', providerId: 'relace', name: 'Main', key: 'saved' },
    { accountId: 'relace--abc123', providerId: 'relace', name: 'Work', key: 'none' }
  ])
})

it('makes no file for a name it did not make, and never takes the own RouterPlus', async () => {
  sealWith({ kind: 'sealed' })
  for (const id of ['relace--../../x', 'routerplus', 'openrouter', 'relace--abc123--abc123']) {
    await expect(saveProviderKey(id, KEY)).rejects.toThrow(/keeps no key/)
  }
  expect(await readdir(folder)).toEqual([])
})

import { mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import {
  _resetSecretStoreForTests,
  setSecretStore,
  type SecretSealing
} from '#shared/secure-storage/secret-store'
import { providerKeysStatus, saveProviderKey } from './provider-key-store'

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

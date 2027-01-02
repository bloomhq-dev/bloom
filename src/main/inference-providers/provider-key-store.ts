// The accounts of the providers Bloom sets up: each key sealed in a file of its own on the computer
// that uses it, and the names the owner gave them in a plain one.
import { randomUUID } from 'node:crypto'
import { readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { z } from 'zod'
import { parseJsonOrNull } from '#shared/json/parse-json-or-null'
import {
  accountTitle,
  managedAccount,
  MANAGED_PROVIDERS,
  rememberAccountNames
} from '#shared/inference-providers/inference-providers'
import type { ProviderKeysStatus } from '#shared/inference-providers/provider-keys'
import { renameFileWithWindowsRetryAsync } from '#shared/file-write/windows-retry-file-operations'
import { lazyZodSchema } from '#shared/schema/lazy-zod-schema'
import { requireEncryptedSecretStore } from '../credentials/project-secrets/project-secret-sealing'
import { createEncryptedApiKeyFileStore } from '../credentials/encrypted-api-key-file-store'
import { ensureOrcaUserDir, orcaUserDir } from '../credentials/orca-user-directory'
import {
  refuseCredentialSealedElsewhere,
  savedCredentialUnreadable
} from '../credentials/saved-credential-readability'

const MAX_KEY_LENGTH = 512
const MAX_NAME_LENGTH = 40
const FIRST_ACCOUNT_NAME = 'Main'

type KeyStore = ReturnType<typeof createEncryptedApiKeyFileStore>
const stores = new Map<string, KeyStore>()

/** Read without waiting by the model lists; every look at the files renews it. */
const present = new Set<string>()

const keyFileName = (accountId: string): string => `inference-provider-${accountId}.enc`

/** Also one whose name was never written: a key nobody sees is one nobody can take away. */
const accountsOnDisk = async (): Promise<string[]> =>
  (await readdir(orcaUserDir()).catch(() => [])).flatMap((file) => {
    const accountId = /^inference-provider-(.+)\.enc$/.exec(file)?.[1]
    return accountId && managedAccount(accountId) ? [accountId] : []
  })

function storeOf(accountId: string) {
  // Only a name Bloom could have made becomes part of a file name.
  const account = managedAccount(accountId)
  if (!account) {
    throw new Error('Bloom keeps no key for this provider.')
  }
  let store = stores.get(accountId)
  if (!store) {
    store = createEncryptedApiKeyFileStore({
      fileName: keyFileName(accountId),
      envelopePrefix: `bloom-inference-provider-${accountId}:v1:`,
      providerLabel: account.provider.name,
      logScope: 'inference-providers'
    })
    stores.set(accountId, store)
  }
  return { provider: account.provider, title: accountTitle(account), store }
}

function note(accountId: string, has: boolean): void {
  if (has) {
    present.add(accountId)
  } else {
    present.delete(accountId)
  }
}

export const accountsWithKey = (): readonly string[] => [...present]

const NamesFile = lazyZodSchema(() => z.object({ names: z.record(z.string(), z.string()) }))
const namesPath = (): string => join(orcaUserDir(), 'inference-provider-accounts.json')

/** The names stay after a key is gone, so past work still says which account did it. */
async function readNames(): Promise<Record<string, string>> {
  const text = await readFile(namesPath(), 'utf8').catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') {
      return null
    }
    throw error
  })
  // A damaged file costs the names, never the accounts themselves.
  const names = NamesFile.safeParse(parseJsonOrNull(text ?? '')).data?.names ?? {}
  return Object.fromEntries(Object.entries(names).filter(([id]) => managedAccount(id)))
}

async function writeNames(names: Record<string, string>): Promise<void> {
  await ensureOrcaUserDir()
  const fresh = `${namesPath()}.${randomUUID()}.tmp`
  try {
    await writeFile(fresh, `${JSON.stringify({ names }, null, 2)}\n`, { mode: 0o600 })
    await renameFileWithWindowsRetryAsync(fresh, namesPath())
  } finally {
    await rm(fresh, { force: true }).catch(() => undefined)
  }
}

let naming: Promise<unknown> = Promise.resolve()

export async function nameAccount(accountId: string, name: string): Promise<void> {
  const { provider } = storeOf(accountId)
  const said = name.trim().replace(/\s+/g, ' ')
  if (!said || said.length > MAX_NAME_LENGTH) {
    throw new Error(`Give this account of ${provider.name} a name of up to 40 letters.`)
  }
  const work = naming.then(async () => {
    await writeNames({ ...(await readNames()), [accountId]: said })
    rememberAccountNames([{ accountId, name: said }])
  })
  naming = work.catch(() => undefined)
  await work
}

/** Linux without a keyring also says it can seal, with a password that everyone knows. */
function canSeal(): boolean {
  try {
    return requireEncryptedSecretStore() !== null
  } catch {
    return false
  }
}

/** These keys spend money, so they are never written where nothing can seal them. */
export async function saveProviderKey(accountId: string, key: string): Promise<void> {
  const { title, store } = storeOf(accountId)
  const trimmed = key.trim()
  // Printable, in one piece: it goes into a request header.
  if (!/^[\x21-\x7e]+$/.test(trimmed) || trimmed.length > MAX_KEY_LENGTH) {
    throw new Error(`That is not a key of ${title}.`)
  }
  if (!canSeal()) {
    throw new Error(`This computer cannot keep a key safely, so the key of ${title} was not saved.`)
  }
  if ((await savedCredentialUnreadable(store.envelopeFile())) === 'sealed-elsewhere') {
    refuseCredentialSealedElsewhere(`key of ${title}`)
  }
  await store.save(trimmed)
  if ((await store.protection()) !== 'sealed') {
    await store.clear()
    note(accountId, false)
    throw new Error(`The key of ${title} could not be sealed, so it was not saved.`)
  }
  note(accountId, true)
}

export async function forgetProviderKey(accountId: string): Promise<void> {
  await storeOf(accountId).store.clear()
  note(accountId, false)
}

/** Null without one; throws a line without the key where it cannot be opened. */
export async function readProviderKey(accountId: string): Promise<string | null> {
  const { title, store } = storeOf(accountId)
  const key = await store.read().catch(() => {
    throw new Error(
      `The key of ${title} cannot be opened on this computer. Enter it again in Settings, Providers.`
    )
  })
  note(accountId, key !== null)
  return key
}

type KeptAccount = {
  accountId: string
  providerId: string
  name: string
  key: ProviderKeysStatus['keys'][number]['key']
}

export async function keptAccounts(): Promise<KeptAccount[]> {
  const [names, onDisk] = await Promise.all([readNames(), accountsOnDisk()])
  const first = MANAGED_PROVIDERS.flatMap(({ id }) => (managedAccount(id) ? [id] : []))
  const accounts = await Promise.all(
    [...new Set([...first, ...Object.keys(names), ...onDisk])].map(
      async (accountId): Promise<KeptAccount> => {
        const { provider, store } = storeOf(accountId)
        const has = await store.has()
        const unreadable = has && (await savedCredentialUnreadable(store.envelopeFile()))
        note(accountId, has && !unreadable)
        return {
          accountId,
          providerId: provider.id,
          name: names[accountId] ?? FIRST_ACCOUNT_NAME,
          key: !has ? 'none' : unreadable ? 'unreadable' : 'saved'
        }
      }
    )
  )
  // A first account that never was is no second one to tell apart.
  const known = accounts.filter(({ accountId, key }) => key !== 'none' || accountId in names)
  rememberAccountNames(known)
  return known
}

export const providerHasKey = async (ofProvider: string): Promise<boolean> =>
  (await keptAccounts()).some(({ providerId, key }) => providerId === ofProvider && key === 'saved')

export async function providerKeysStatus(): Promise<ProviderKeysStatus> {
  const accounts = await keptAccounts()
  const keyOf = new Map(accounts.map(({ accountId, key }) => [accountId, key]))
  return {
    canSeal: canSeal(),
    keys: MANAGED_PROVIDERS.filter(({ id }) => managedAccount(id)).map(({ id }) => ({
      providerId: id,
      key: keyOf.get(id) ?? 'none'
    }))
  }
}

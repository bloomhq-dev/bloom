// The accounts of every computer, asked from each of them and put together by account.
import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  useComputers,
  type Computer
} from '@/components/status-bar/resources/computers/use-computers'
import { forgetHostModelCatalogSnapshots } from '@/runtime/native-chat/model-catalogs/host-model-catalog-snapshots'
import { useIntlLocale, useTranslate } from '@/i18n/use-translate'
import {
  managedAccount,
  newAccountId,
  rememberAccountNames,
  ROUTING_RUNTIMES
} from '#shared/inference-providers/inference-providers'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import { runtimeEnvironmentSupportsCapability } from '@/runtime/rpc/compatibility/runtime-capability-proof'
import { errorMessage } from '#shared/errors/error-message'
import type {
  InferenceProvidersStatus,
  ProviderKeysStatus
} from '#shared/inference-providers/provider-keys'
import type { RuntimeClientTarget } from '#shared/remote-runtime/host-catalog/runtime-client-target'
import { INFERENCE_ACCOUNTS_RUNTIME_CAPABILITY } from '#shared/remote-runtime/protocol/account-runtime-capabilities'
import type {
  ProviderAccountActions,
  ProviderAccountView,
  ProviderComputer
} from './provider-account-view'
import type { ProvidersViewProps } from './ProvidersView'

const NO_FOLLOWED = { hostId: null, label: null }
const WAIT = { timeoutMs: 30_000 }
const TEST_WAIT = { timeoutMs: 75_000 }
const LOCAL: RuntimeClientTarget = { kind: 'local' }

type Answer = InferenceProvidersStatus | 'older' | 'away'
type Place = {
  id: string
  name: string
  isHere: boolean
  environmentId: string | null
  on: boolean
}

/** A Bloom from before the accounts tells only of keys. */
const answerOf = (reply: InferenceProvidersStatus | ProviderKeysStatus): Answer =>
  'accounts' in reply ? reply : 'older'

const targetOf = ({ environmentId }: Place): RuntimeClientTarget =>
  environmentId === null ? LOCAL : { kind: 'environment', environmentId }

/** This computer answers itself; another through the server it can be reached on. */
function placeOf(computer: Computer): Place {
  const server = computer.servers.find(({ contact }) => contact === 'on') ?? computer.servers[0]
  return {
    id: computer.id,
    name: computer.label,
    isHere: computer.isThis,
    environmentId: computer.isThis ? null : (server?.environmentId ?? null),
    on: computer.isThis || server?.contact === 'on'
  }
}

async function readPlace(place: Place): Promise<Answer> {
  const { environmentId } = place
  if (!place.on) {
    return 'away'
  }
  try {
    return environmentId !== null &&
      !(await runtimeEnvironmentSupportsCapability(
        environmentId,
        INFERENCE_ACCOUNTS_RUNTIME_CAPABILITY
      ))
      ? 'older'
      : await callRuntimeRpc(targetOf(place), 'inferenceProviders.check', null, WAIT)
  } catch {
    return 'away'
  }
}

function computerAs(
  { id, name, isHere }: Place,
  answer: Answer | undefined,
  accountId: string | null
): ProviderComputer {
  const unknown = { id, name, isHere, openCode: null, account: null }
  if (answer === undefined || typeof answer === 'string') {
    return { ...unknown, state: answer ?? 'reading' }
  }
  const account = answer.accounts.find((each) => each.accountId === accountId) ?? null
  const key = account?.key ?? 'none'
  return {
    ...unknown,
    openCode: answer.openCode,
    account,
    state: key === 'none' && !answer.canSeal ? 'cannot-seal' : key
  }
}

/** Gone once no computer has its key; one that is away may still have it. */
function accountsIn(
  places: readonly Place[],
  answers: Readonly<Record<string, Answer>>
): (ProviderAccountView & { providerId: string })[] {
  const names = new Map<string, string>()
  for (const place of places) {
    const answer = answers[place.id]
    for (const { accountId, name } of typeof answer === 'object' ? answer.accounts : []) {
      // This computer stands first, so its name for an account wins.
      names.set(accountId, names.get(accountId) ?? name)
    }
  }
  return [...names].flatMap(([id, name]) => {
    const computers = places.map((place) => computerAs(place, answers[place.id], id))
    const isThere = computers.some(({ state }) => state === 'saved' || state === 'unreadable')
    const provider = managedAccount(id)?.provider
    return provider && isThere ? [{ id, name, computers, providerId: provider.id }] : []
  })
}

const randomSuffix = (): string =>
  Array.from(crypto.getRandomValues(new Uint8Array(6)), (byte) => (byte % 36).toString(36)).join('')

export function useProviderAccounts(): ProvidersViewProps {
  const t = useTranslate()
  const locale = useIntlLocale()
  const computers = useComputers(NO_FOLLOWED)
  const places = useMemo(
    () => computers.map(placeOf).sort((a, b) => Number(b.isHere) - Number(a.isHere)),
    [computers]
  )
  const [read, setRead] = useState<{ answers: Readonly<Record<string, Answer>>; at: number }>(
    () => ({ answers: {}, at: Date.now() })
  )
  const note = useCallback((id: string, answer: Answer) => {
    if (typeof answer === 'object') {
      rememberAccountNames(answer.accounts)
    }
    setRead(({ answers }) => ({ answers: { ...answers, [id]: answer }, at: Date.now() }))
  }, [])
  // `places` is made anew each time the list is; only what it says asks again.
  const asked = JSON.stringify(places)
  useEffect(() => {
    let current = true
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: written one line above.
    for (const place of JSON.parse(asked) as Place[]) {
      void readPlace(place).then((answer) => current && note(place.id, answer))
    }
    return () => {
      current = false
    }
  }, [asked, note])
  const { answers, at: now } = read
  const accounts = accountsIn(places, answers)

  /** The models follow the key, so the lists of that computer are read again. */
  const noteChange = (place: Place, reply: InferenceProvidersStatus | ProviderKeysStatus): void => {
    note(place.id, answerOf(reply))
    forgetHostModelCatalogSnapshots(targetOf(place), ROUTING_RUNTIMES, { refreshChats: true })
  }
  const at = (id: string): Place => {
    const place = places.find((each) => each.id === id)
    if (!place) {
      throw new Error('This computer is no longer in the list.')
    }
    return place
  }
  /** One computer that fails does not hold back the others; all failures are told. */
  const onEach = async (ids: readonly string[], work: (place: Place) => Promise<void>) => {
    const failed = await Promise.all(
      ids.map(at).map((place) =>
        work(place).then(
          () => [],
          (error: unknown) => [`${place.name}: ${errorMessage(error)}`]
        )
      )
    )
    if (failed.flat().length > 0) {
      throw new Error(failed.flat().join(' '))
    }
  }
  const actionsOf = (ofProvider: string): ProviderAccountActions => ({
    save: (accountId, { name, key }, ids) => {
      const providerId = accountId ?? newAccountId(ofProvider, randomSuffix())
      return onEach(ids, async (place) => {
        const params = { providerId, key, name }
        noteChange(
          place,
          await callRuntimeRpc(targetOf(place), 'inferenceProviders.saveKey', params, WAIT)
        )
      })
    },
    rename: (providerId, name) => {
      const holders = accounts.find(({ id }) => id === providerId)?.computers ?? []
      return onEach(
        holders.flatMap(({ id, account }) => (account ? [id] : [])),
        async (place) =>
          noteChange(
            place,
            await callRuntimeRpc(
              targetOf(place),
              'inferenceProviders.rename',
              { providerId, name },
              WAIT
            )
          )
      )
    },
    give: async (providerId, id) => {
      const place = at(id)
      const { environmentId } = place
      if (environmentId !== null) {
        // This computer sends its own key, so no window ever holds it.
        const params = { providerId, environmentId }
        noteChange(place, await callRuntimeRpc(LOCAL, 'inferenceProviders.giveKey', params, WAIT))
      }
    },
    takeOut: async (providerId, id) =>
      noteChange(
        at(id),
        await callRuntimeRpc(targetOf(at(id)), 'inferenceProviders.forgetKey', { providerId }, WAIT)
      ),
    test: (providerId, ids) =>
      onEach(ids, async (place) =>
        note(
          place.id,
          await callRuntimeRpc(
            targetOf(place),
            'inferenceProviders.test',
            { providerId },
            TEST_WAIT
          )
        )
      )
  })
  return {
    accountsOf: (providerId) => accounts.filter((each) => each.providerId === providerId),
    blank: places.map((place) => computerAs(place, answers[place.id], null)),
    actionsOf,
    wording: { t, locale, now }
  }
}

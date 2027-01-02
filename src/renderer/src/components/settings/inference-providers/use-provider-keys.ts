// Which computers hold the key of which provider, asked from each of them.
import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  useComputers,
  type Computer
} from '@/components/status-bar/resources/computers/use-computers'
import { forgetHostModelCatalogSnapshots } from '@/runtime/native-chat/model-catalogs/host-model-catalog-snapshots'
import { ROUTING_RUNTIMES } from '#shared/inference-providers/inference-providers'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import { runtimeEnvironmentSupportsCapability } from '@/runtime/rpc/compatibility/runtime-capability-proof'
import { errorMessage } from '#shared/errors/error-message'
import type { ProviderKeysStatus } from '#shared/inference-providers/provider-keys'
import type { RuntimeClientTarget } from '#shared/remote-runtime/host-catalog/runtime-client-target'
import { INFERENCE_PROVIDERS_RUNTIME_CAPABILITY } from '#shared/remote-runtime/protocol/account-runtime-capabilities'
import type { ProviderComputer, ProviderKeyActions } from './ProviderKeyCard'

const NO_FOLLOWED = { hostId: null, label: null }
const WAIT = { timeoutMs: 20_000 }
const LOCAL: RuntimeClientTarget = { kind: 'local' }

type Answer = ProviderKeysStatus | 'older' | 'away'
type Place = {
  id: string
  name: string
  isHere: boolean
  environmentId: string | null
  on: boolean
}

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
        INFERENCE_PROVIDERS_RUNTIME_CAPABILITY
      ))
      ? 'older'
      : await callRuntimeRpc(targetOf(place), 'inferenceProviders.status', null, WAIT)
  } catch {
    return 'away'
  }
}

function stateOf(answer: Answer | undefined, providerId: string): ProviderComputer['state'] {
  if (answer === undefined) {
    return 'reading'
  }
  if (typeof answer === 'string') {
    return answer
  }
  const key = answer.keys.find((each) => each.providerId === providerId)?.key ?? 'none'
  return key === 'none' && !answer.canSeal ? 'cannot-seal' : key
}

export function useProviderKeys(): {
  computersOf: (providerId: string) => ProviderComputer[]
  actionsOf: (providerId: string) => ProviderKeyActions
} {
  const computers = useComputers(NO_FOLLOWED)
  const places = useMemo(() => computers.map(placeOf), [computers])
  const [answers, setAnswers] = useState<Readonly<Record<string, Answer>>>({})
  const note = useCallback(
    (id: string, answer: Answer) => setAnswers((known) => ({ ...known, [id]: answer })),
    []
  )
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
  /** The models follow the key, so the lists of that computer are read again. */
  const noteChange = (place: Place, answer: Answer): void => {
    note(place.id, answer)
    forgetHostModelCatalogSnapshots(targetOf(place), ROUTING_RUNTIMES, { refreshChats: true })
  }

  const actionsOf = (providerId: string): ProviderKeyActions => {
    const at = (id: string): Place => {
      const place = places.find((each) => each.id === id)
      if (!place) {
        throw new Error('This computer is no longer in the list.')
      }
      return place
    }
    return {
      save: async (key, ids) => {
        const failed: string[] = []
        for (const place of ids.map(at)) {
          try {
            const params = { providerId, key }
            noteChange(
              place,
              await callRuntimeRpc(targetOf(place), 'inferenceProviders.saveKey', params, WAIT)
            )
          } catch (error) {
            failed.push(`${place.name}: ${errorMessage(error)}`)
          }
        }
        if (failed.length > 0) {
          throw new Error(failed.join(' '))
        }
      },
      give: async (id) => {
        const place = at(id)
        const { environmentId } = place
        if (environmentId !== null) {
          // This computer sends its own key, so no window ever holds it.
          const params = { providerId, environmentId }
          noteChange(place, await callRuntimeRpc(LOCAL, 'inferenceProviders.giveKey', params, WAIT))
        }
      },
      takeOut: async (id) =>
        noteChange(
          at(id),
          await callRuntimeRpc(
            targetOf(at(id)),
            'inferenceProviders.forgetKey',
            { providerId },
            WAIT
          )
        )
    }
  }
  return {
    computersOf: (providerId) =>
      places.map(({ id, name, isHere }) => ({
        id,
        name,
        isHere,
        state: stateOf(answers[id], providerId)
      })),
    actionsOf
  }
}

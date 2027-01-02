import { useEffect, useState } from 'react'
import { launchModelLabel, pickerModelName } from '@/components/agent/agent-launch-model-label'
import { routedModelWords } from '#shared/agent-session/options/model-catalog/model-origin'
import { readModelMenuCatalog } from '@/runtime/native-chat/model-catalogs/model-menu-catalog-read'
import type { AgentSessionModelCatalogResult } from '#shared/agent-session/agent-session-wire'
import {
  labelFromModelId,
  savedModelLabel,
  withoutWindowSuffix
} from '#shared/agent-session/options/model-catalog/model-id-label'
import { isPiModelOptionId } from '#shared/agent-session/options/catalog-providers/agent-session-option-catalog-pi'
import { getProviderDisplayName } from '#shared/agent-usage/display/usage-provider-windows'
import type { InferenceProvider } from '#shared/inference-providers/inference-providers'
import type { RuntimeClientTarget } from '#shared/remote-runtime/host-catalog/runtime-client-target'
import type { TeamStart } from './team-start'

export type ModelWords = { name: string; provider?: string; source?: InferenceProvider }

/** "gpt-6.2-sol" as Codex writes it in its own list: "GPT-6.2-Sol". */
function codexName(id: string): string | undefined {
  const [, version, name] = /^gpt-([\d.]+)-([a-z]+)$/.exec(id) ?? []
  return version && name ? `GPT-${version}-${name[0]!.toUpperCase()}${name.slice(1)}` : undefined
}

/** The model's own name and the company it runs through, as the agent's list has them. */
export function modelWords(
  agent: string,
  id: string,
  catalog: AgentSessionModelCatalogResult | undefined
): ModelWords {
  const listed =
    catalog && catalog.origin !== 'unknown'
      ? (catalog.models.find((model) => model.id === id) ??
        catalog.models.find((model) => withoutWindowSuffix(model.id) === withoutWindowSuffix(id)))
      : undefined
  const routed = routedModelWords(agent, listed ?? { id, label: id })
  if (routed) {
    return { name: routed.name, provider: routed.source.name, source: routed.source }
  }
  // "routerplus/deepseek/deepseek-v4.1": Pi puts the company in front too.
  const company =
    agent === 'pi' && isPiModelOptionId(id)
      ? getProviderDisplayName(id.slice(0, id.indexOf('/')))
      : undefined
  if (listed && catalog) {
    const words = pickerModelName(
      { agent, catalog } as Parameters<typeof pickerModelName>[0],
      listed
    )
    return company ? { name: words.name, provider: company } : words
  }
  if (company) {
    return { name: labelFromModelId(id.slice(id.lastIndexOf('/') + 1)), provider: company }
  }
  const known = launchModelLabel(agent, id)
  return { name: known && known !== id ? known : (codexName(id) ?? savedModelLabel(agent, id)) }
}

const isNamedWithoutList = ({ agent, model }: TeamStart): boolean =>
  model !== undefined && modelWords(agent, model, undefined).name !== model

type Lists = Readonly<Record<string, AgentSessionModelCatalogResult>>

/** Reads the lists of the agents whose model has no name without one; one read for each agent. */
export function useModelLists(
  target: RuntimeClientTarget,
  starts: readonly (TeamStart | null)[],
  enabled: boolean
): Lists {
  const [lists, setLists] = useState<Lists>({})
  const needed = [
    ...new Set(starts.flatMap((each) => (each && !isNamedWithoutList(each) ? [each.agent] : [])))
  ]
    .toSorted()
    .join('\n')
  const host = target.kind === 'environment' ? target.environmentId : null
  useEffect(() => {
    if (!enabled || !needed) {
      return
    }
    const controller = new AbortController()
    const from =
      host === null
        ? ({ kind: 'local' } as const)
        : ({ kind: 'environment', environmentId: host } as const)
    for (const agent of needed.split('\n')) {
      void readModelMenuCatalog({ target: from, agent }, true, controller.signal)
        .then((catalog) => {
          if (catalog && !controller.signal.aborted) {
            setLists((known) => ({ ...known, [agent]: catalog }))
          }
        })
        // Without the list the model's id stands there.
        .catch(() => undefined)
    }
    return () => controller.abort()
  }, [enabled, needed, host])
  return lists
}

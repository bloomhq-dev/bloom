import type { InferenceProvider } from '#shared/inference-providers/inference-providers'

/** What a closed field says in place of the agent's own summary. */
export type TriggerWords = {
  label: string
  detail?: string
  source?: InferenceProvider
  model?: string
}

export const triggerProps = (words: TriggerWords | null) =>
  words
    ? {
        triggerLabel: words.label,
        triggerDetail: words.detail,
        triggerSource: words.source,
        triggerModel: words.model
      }
    : {}

// The dial Light, Balanced, Thorough: what each step means per agent. The one place that names models.

export const CARE_STEPS = ['light', 'balanced', 'thorough'] as const
export type CareStep = (typeof CARE_STEPS)[number]

export type CareSetup = { model: string; effort: string }

/** `agent-cli-model-requirements.json` must list every model here; the test says when one is gone. */
export const CARE_SETUPS = {
  claude: {
    light: { model: 'claude-sonnet-5-6', effort: 'medium' },
    balanced: { model: 'claude-opus-5-6', effort: 'medium' },
    thorough: { model: 'claude-opus-5-6', effort: 'high' }
  },
  codex: {
    light: { model: 'gpt-6.1-terra', effort: 'medium' },
    balanced: { model: 'gpt-6.2-sol', effort: 'medium' },
    thorough: { model: 'gpt-6.2-sol', effort: 'high' }
  }
} as const satisfies Record<string, Record<CareStep, CareSetup>>

export type CareAgent = keyof typeof CARE_SETUPS

/** Workers a chat and its helpers may have at work at once, unless it asks for more. */
export const CARE_WORKER_LIMIT: Record<CareStep, number> = { light: 1, balanced: 3, thorough: 3 }

/** The step someone chose, with what it stood for then. */
export type CareChoice = CareSetup & { step: CareStep; agent: CareAgent }

export const isCareAgent = (agent: string | null | undefined): agent is CareAgent =>
  typeof agent === 'string' && Object.hasOwn(CARE_SETUPS, agent)

export const careChoice = (agent: CareAgent, step: CareStep): CareChoice => ({
  step,
  agent,
  ...CARE_SETUPS[agent][step]
})

/** A listed id can carry its window (`claude-opus-5-6[1m]`). */
export const careModelId = (model: string): string => model.replace(/\[\d+[km]\]$/i, '')

/** A step holds only while the chat still runs what it set; any other pick makes it an own choice. */
export function careChoiceHolds(
  choice: CareChoice | null | undefined,
  agent: string | null | undefined,
  options: Readonly<Record<string, string | undefined>> | undefined
): choice is CareChoice {
  return (
    choice !== null &&
    choice !== undefined &&
    choice.agent === agent &&
    options?.model !== undefined &&
    careModelId(options.model) === choice.model &&
    options.effort === choice.effort &&
    options.ultracode !== 'true'
  )
}

// How much context an agent works with before it summarizes: which sizes a model can have, what it
// has when nobody chose, and how Claude and Codex are told at their start.
import { baseModelId, hasWindowSuffix } from '../agent-session/options/model-catalog/model-id-label'

export const CONTEXT_SIZES = [200_000, 400_000, 1_000_000] as const

/** What the person chose per model, where it is not what that model has by itself. */
export type ContextChoices = Readonly<Record<string, number>>

type ContextSettings = { teamRoles?: { context?: ContextChoices } } | null | undefined

/** Anthropic recommends `auto`, "400K" on these models: code.claude.com/docs/en/model-config. */
const CLAUDE_RECOMMENDED = 400_000
/** Said outright for a model picked by hand with `[1m]`: some sign-ins get 400k for that one too. */
const CLAUDE_BY_HAND = 1_000_000
/** Every Claude start gets these, so a chat that switches models keeps each model's own size. */
const CLAUDE_MODELS = [
  'claude-opus-5-6',
  'claude-sonnet-5-6',
  'claude-haiku-5-5',
  'claude-fable-5-2',
  'claude-opus-5-5',
  'claude-sonnet-5-5'
]

/** What Codex gives each model by itself; OpenAI recommends no size, so nothing is sent unless chosen. */
const CODEX_WINDOWS: Readonly<Record<string, number>> = {
  'gpt-6.3-astra': 272_000,
  'gpt-6.2-sol': 500_000,
  'gpt-6.2-astra': 272_000,
  'gpt-6.1-sol': 500_000,
  'gpt-6.1-terra': 500_000,
  'gpt-6-luna': 272_000
}

/** Claude models with a 1M window of their own: Fable, Haiku 5.5, Sonnet 5 and Opus 4.7, and later. */
function isLargeClaudeModel(model: string): boolean {
  const [, family, major, minor] = /^claude-([a-z]+)-(\d+)(?:-(\d{1,2}))?$/.exec(model) ?? []
  const version = Number(major) * 100 + Number(minor ?? 0)
  return (
    family === 'fable' ||
    (family === 'haiku' && version >= 505) ||
    (family === 'sonnet' && version >= 500) ||
    (family === 'opus' && version >= 407)
  )
}

/** `null` is the size the agent gives the model itself; no sizes means there is nothing to choose. */
export function contextSizesOf(
  agent: string,
  model: string
): { sizes: readonly number[]; start: number | null } {
  const id = baseModelId(model)
  if (agent === 'claude' && isLargeClaudeModel(id)) {
    return { sizes: CONTEXT_SIZES, start: CLAUDE_RECOMMENDED }
  }
  const window = agent === 'codex' && Object.hasOwn(CODEX_WINDOWS, id) ? CODEX_WINDOWS[id]! : 0
  return { sizes: CONTEXT_SIZES.filter((size) => size < window), start: null }
}

/** The size `model` works with; null when the agent decides. */
export function contextSizeOf(
  choices: ContextChoices | undefined,
  agent: string,
  model: string
): number | null {
  const { sizes, start } = contextSizesOf(agent, model)
  const id = baseModelId(model)
  const chosen = choices && Object.hasOwn(choices, id) ? choices[id] : undefined
  return chosen !== undefined && sizes.includes(chosen) ? chosen : start
}

/** Keeps only what differs from the model's start, so two computers that do the same look the same. */
export function withContextSize(
  choices: ContextChoices | undefined,
  agent: string,
  model: string,
  size: number | null
): ContextChoices | undefined {
  const id = baseModelId(model)
  const { [id]: _before, ...others } = choices ?? {}
  const next =
    size === null || size === contextSizesOf(agent, model).start
      ? others
      : { ...others, [id]: size }
  return Object.keys(next).length > 0 ? next : undefined
}

const claudeFamily = (model: string): string =>
  baseModelId(model)
    .replace(/^claude-/, '')
    .split('-')[0]!

/** Claude's own per-model setting, for this start only. A 1M model picked by hand (`[1m]`) gets its 1M. */
export function claudeContextSettings(
  settings: ContextSettings,
  picked: string | undefined
): { modelSettings: Record<string, { autoCompactWindow: number }> } {
  const byHand = picked !== undefined && hasWindowSuffix(picked) ? claudeFamily(picked) : null
  const choices = settings?.teamRoles?.context
  const models = new Set([
    ...CLAUDE_MODELS,
    ...Object.keys(choices ?? {}),
    ...(picked ? [baseModelId(picked)] : [])
  ])
  return {
    modelSettings: Object.fromEntries(
      [...models].flatMap((model) => {
        const size =
          claudeFamily(model) === byHand && isLargeClaudeModel(model)
            ? CLAUDE_BY_HAND
            : contextSizeOf(choices, 'claude', model)
        return size === null ? [] : [[model, { autoCompactWindow: size }]]
      })
    )
  }
}

/** Codex's own setting for the window, only when the person chose one for this model. */
export const codexContextWindow = (
  settings: ContextSettings,
  model: string | undefined
): number | null =>
  model === undefined ? null : contextSizeOf(settings?.teamRoles?.context, 'codex', model)

/** A Claude terminal takes one size for all its models: that of the model it starts on. */
export function claudeTerminalContextSize(
  settings: ContextSettings,
  model: string | undefined
): number | null {
  // An alias (`opus`), or the account's own default, stands for the newest of them.
  const id = model === undefined ? 'opus' : baseModelId(model)
  const known = CLAUDE_MODELS.find((each) => claudeFamily(each) === id) ?? id
  if (model !== undefined && hasWindowSuffix(model)) {
    return isLargeClaudeModel(known) ? CLAUDE_BY_HAND : null
  }
  return contextSizeOf(settings?.teamRoles?.context, 'claude', known)
}
